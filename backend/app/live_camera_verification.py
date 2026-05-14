from __future__ import annotations

import base64
import io
import json
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from PIL import Image, ImageOps

from .config import settings
from .models import StudentRegistration
from .services import refresh_verification_status


MAX_IMAGE_BYTES = 5 * 1024 * 1024
MIN_IMAGE_DIMENSION = 360
MIN_BRIGHTNESS = 35.0
MAX_BRIGHTNESS = 225.0
MIN_BLUR_SCORE = 140.0

DATA_URL_PATTERN = re.compile(r'^data:(image/(?:jpeg|jpg|png));base64,(.+)$', re.IGNORECASE)


@dataclass
class LiveCameraVerificationOutcome:
    accepted: bool
    public_message: str | None


def _build_reference(registration_id: str) -> str:
    return f'DBG-CAM-{registration_id}'


def _measure_quality(image: Image.Image) -> dict[str, float | int]:
    grayscale = ImageOps.grayscale(image)
    if max(grayscale.size) > 320:
        thumbnail = grayscale.copy()
        thumbnail.thumbnail((320, 320))
        grayscale = thumbnail

    width, height = grayscale.size
    pixels = list(grayscale.getdata())
    brightness = sum(pixels) / max(1, len(pixels))

    laplacian_values: list[float] = []
    for y in range(1, height - 1):
        row_offset = y * width
        for x in range(1, width - 1):
            idx = row_offset + x
            laplacian = (
                (4 * pixels[idx])
                - pixels[idx - 1]
                - pixels[idx + 1]
                - pixels[idx - width]
                - pixels[idx + width]
            )
            laplacian_values.append(float(laplacian))

    if laplacian_values:
        mean = sum(laplacian_values) / len(laplacian_values)
        variance = sum((value - mean) ** 2 for value in laplacian_values) / len(laplacian_values)
    else:
        variance = 0.0

    return {
        'width': width,
        'height': height,
        'brightness': round(brightness, 2),
        'blur_score': round(variance, 2),
    }


def _parse_image_data_url(image_data_url: str) -> tuple[bytes, str]:
    match = DATA_URL_PATTERN.match(image_data_url.strip())
    if not match:
        raise ValueError('Use the live camera capture button to submit your photo.')

    mime_type = match.group(1).lower().replace('jpg', 'jpeg')
    image_bytes = base64.b64decode(match.group(2), validate=True)
    if not image_bytes:
        raise ValueError('Captured image is empty. Retake your photo.')
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError('Captured image is too large. Retake your photo.')

    return image_bytes, mime_type


def _open_image(image_bytes: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(image_bytes))
    image.load()
    return ImageOps.exif_transpose(image).convert('RGB')


def _save_image(registration_id: str, image: Image.Image) -> str:
    target_dir = settings.registration_capture_dir / registration_id
    target_dir.mkdir(parents=True, exist_ok=True)

    filename = f"{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S')}-{secrets.token_hex(4)}.jpg"
    target_path = target_dir / filename
    image.save(target_path, format='JPEG', quality=90, optimize=True)
    return str(target_path)


def _mark_failed(registration: StudentRegistration, message: str, payload: dict[str, Any]) -> LiveCameraVerificationOutcome:
    registration.kyc_provider = 'browser_camera'
    registration.kyc_session_id = None
    registration.kyc_reference = _build_reference(registration.id)
    registration.kyc_status = 'failed'
    registration.kyc_verification_url = None
    registration.kyc_last_error = message
    registration.kyc_verified_at = None
    registration.kyc_payload_json = json.dumps(payload, ensure_ascii=True)
    refresh_verification_status(registration)
    return LiveCameraVerificationOutcome(accepted=False, public_message=message)


def _send_whatsapp_review(registration: StudentRegistration, image_path: Path) -> dict[str, Any]:
    if not (
        settings.whatsapp_access_token
        and settings.whatsapp_phone_number_id
        and settings.whatsapp_review_recipient_phone
    ):
        return {'attempted': False, 'status': 'not_configured'}

    base_url = (
        f'https://graph.facebook.com/'
        f'{settings.whatsapp_cloud_api_version.strip("/")}/'
        f'{settings.whatsapp_phone_number_id}'
    )
    headers = {'Authorization': f'Bearer {settings.whatsapp_access_token}'}
    caption = (
        f'Darcbugs student registration review\n'
        f'Name: {registration.full_name}\n'
        f'Phone: {registration.phone_number}\n'
        f'Department: {registration.department}\n'
        f'Level: {registration.level}\n'
        f'Matric: {registration.matric_number}\n'
        f'Hostel: {registration.hostel_address}\n'
        f'Emergency: {registration.emergency_contact_name} ({registration.emergency_contact_phone})\n'
        f'Registration ID: {registration.id}'
    )

    try:
        timeout = httpx.Timeout(30.0)
        with httpx.Client(timeout=timeout) as client:
            with image_path.open('rb') as image_file:
                upload_response = client.post(
                    f'{base_url}/media',
                    headers=headers,
                    data={'messaging_product': 'whatsapp'},
                    files={'file': (image_path.name, image_file, 'image/jpeg')},
                )
            upload_response.raise_for_status()
            upload_data = upload_response.json()
            media_id = upload_data.get('id')
            if not media_id:
                return {'attempted': True, 'status': 'failed', 'error': 'WhatsApp did not return a media id.'}

            message_response = client.post(
                f'{base_url}/messages',
                headers={**headers, 'Content-Type': 'application/json'},
                json={
                    'messaging_product': 'whatsapp',
                    'to': settings.whatsapp_review_recipient_phone,
                    'type': 'image',
                    'image': {
                        'id': media_id,
                        'caption': caption[:1024],
                    },
                },
            )
            message_response.raise_for_status()
            message_data = message_response.json()
    except httpx.HTTPError as exc:
        return {'attempted': True, 'status': 'failed', 'error': str(exc)}

    return {
        'attempted': True,
        'status': 'sent',
        'media_id': media_id,
        'response': message_data,
    }


def apply_live_camera_verification(
    registration: StudentRegistration,
    image_data_url: str,
    client_blur_score: float | None = None,
    client_face_count: int | None = None,
) -> LiveCameraVerificationOutcome:
    submitted_at = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        'source': 'live_camera',
        'submitted_at': submitted_at.isoformat(),
        'client_blur_score': client_blur_score,
        'client_face_count': client_face_count,
    }

    try:
        image_bytes, mime_type = _parse_image_data_url(image_data_url)
        image = _open_image(image_bytes)
    except Exception as exc:
        payload['validation'] = {'accepted': False, 'reason': 'invalid_capture'}
        return _mark_failed(registration, str(exc), payload)

    width, height = image.size
    payload['original_size'] = {'width': width, 'height': height}
    if min(width, height) < MIN_IMAGE_DIMENSION:
        payload['validation'] = {'accepted': False, 'reason': 'small_image'}
        return _mark_failed(
            registration,
            'Photo is too small. Move closer and retake your photo.',
            payload,
        )

    if client_face_count is not None and client_face_count > 1:
        payload['validation'] = {'accepted': False, 'reason': 'multiple_faces'}
        return _mark_failed(
            registration,
            'Only one face should appear in the camera frame.',
            payload,
        )

    quality = _measure_quality(image)
    payload['quality'] = quality

    brightness = float(quality['brightness'])
    blur_score = float(quality['blur_score'])

    if brightness < MIN_BRIGHTNESS:
        payload['validation'] = {'accepted': False, 'reason': 'too_dark'}
        return _mark_failed(
            registration,
            'Photo is too dark. Move to better light and retake it.',
            payload,
        )

    if brightness > MAX_BRIGHTNESS:
        payload['validation'] = {'accepted': False, 'reason': 'too_bright'}
        return _mark_failed(
            registration,
            'Photo is too bright. Reduce glare and retake it.',
            payload,
        )

    if blur_score < MIN_BLUR_SCORE:
        payload['validation'] = {'accepted': False, 'reason': 'too_blurry'}
        return _mark_failed(
            registration,
            'Photo is too blurry. Hold still and retake it.',
            payload,
        )

    saved_path = _save_image(registration.id, image)
    whatsapp_result = _send_whatsapp_review(registration, Path(saved_path))

    payload['validation'] = {'accepted': True}
    payload['saved_path'] = saved_path
    payload['mime_type'] = mime_type
    payload['whatsapp'] = whatsapp_result

    registration.kyc_provider = 'browser_camera'
    registration.kyc_session_id = None
    registration.kyc_reference = _build_reference(registration.id)
    registration.kyc_status = 'verified'
    registration.kyc_verification_url = None
    registration.kyc_last_error = None
    registration.kyc_verified_at = submitted_at
    registration.kyc_payload_json = json.dumps(payload, ensure_ascii=True)
    refresh_verification_status(registration)

    return LiveCameraVerificationOutcome(accepted=True, public_message=None)
