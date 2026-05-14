from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
from io import BytesIO
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from .models import (
    AccessCard,
    CardStatus,
    PaymentStatus,
    StudentRegistration,
    VerificationStatus,
    Wallet,
)


FINAL_STATUSES = {
    VerificationStatus.APPROVED,
    VerificationStatus.REJECTED,
    VerificationStatus.RESTRICTED,
    VerificationStatus.DEACTIVATED,
}


def is_kyc_verified(registration: StudentRegistration) -> bool:
    return registration.kyc_status == 'verified'


def refresh_verification_status(registration: StudentRegistration) -> None:
    if registration.deactivated:
        registration.verification_status = VerificationStatus.DEACTIVATED
        return

    if registration.restricted:
        registration.verification_status = VerificationStatus.RESTRICTED
        return

    if registration.verification_status in {
        VerificationStatus.APPROVED,
        VerificationStatus.REJECTED,
    }:
        return

    if registration.payment_status == PaymentStatus.PAID and is_kyc_verified(registration):
        registration.verification_status = VerificationStatus.PENDING_ADMIN_APPROVAL
        return

    if registration.payment_status in {PaymentStatus.PENDING, PaymentStatus.FAILED}:
        registration.verification_status = VerificationStatus.PAYMENT_PENDING
        return

    if is_kyc_verified(registration):
        registration.verification_status = VerificationStatus.LIVENESS_VERIFIED
        return

    if registration.kyc_status in {'session_created', 'pending', 'review_required'}:
        registration.verification_status = VerificationStatus.SELFIE_UPLOADED
        return

    registration.verification_status = VerificationStatus.PROFILE_SUBMITTED


def create_payment_reference() -> str:
    return f'DBG-{secrets.token_hex(4).upper()}'


def create_wallet_if_missing(db: Session, registration: StudentRegistration) -> Wallet:
    if registration.wallet:
        return registration.wallet

    wallet = Wallet(registration_id=registration.id, balance_ngn=0, currency='NGN')
    db.add(wallet)
    db.flush()
    registration.wallet = wallet
    return wallet


def serialize_registration(registration: StudentRegistration) -> dict[str, Any]:
    return {
        'id': registration.id,
        'registration_id': registration.id,
        'full_name': registration.full_name,
        'phone_number': registration.phone_number,
        'department': registration.department,
        'level': registration.level,
        'matric_number': registration.matric_number,
        'hostel_address': registration.hostel_address,
        'emergency_contact_name': registration.emergency_contact_name,
        'emergency_contact_phone': registration.emergency_contact_phone,
        'kyc': {
            'provider': registration.kyc_provider,
            'session_id': registration.kyc_session_id,
            'reference': registration.kyc_reference,
            'status': registration.kyc_status,
            'verification_url': registration.kyc_verification_url,
            'last_error': registration.kyc_last_error,
            'verified_at': registration.kyc_verified_at,
            'payload': json.loads(registration.kyc_payload_json) if registration.kyc_payload_json else None,
        },
        'registration_fee_ngn': registration.registration_fee_ngn,
        'payment_status': registration.payment_status,
        'payment_reference': registration.payment_reference,
        'verification_status': registration.verification_status,
        'account_active': registration.account_active,
        'restricted': registration.restricted,
        'deactivated': registration.deactivated,
        'admin_reviewed_by': registration.admin_reviewed_by,
        'admin_note': registration.admin_note,
        'admin_reviewed_at': registration.admin_reviewed_at,
        'created_at': registration.created_at,
        'updated_at': registration.updated_at,
        'wallet': registration.wallet,
        'has_access_card_pin': registration.card_pin is not None,
    }


def generate_access_card_id() -> str:
    return f'DBGC-{secrets.token_hex(4).upper()}'


def generate_access_card_token() -> str:
    return f'tk_{secrets.token_urlsafe(18)}'


def generate_internal_verification_code() -> str:
    return secrets.token_hex(3).upper()


def hash_access_card_pin(pin: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.sha256(f'{salt}:{pin}'.encode('utf-8')).hexdigest()
    return f'{salt}${digest}'


def verify_access_card_pin(pin: str, pin_hash: str | None) -> bool:
    if not pin_hash or '$' not in pin_hash:
        return False
    salt, expected_hash = pin_hash.split('$', 1)
    candidate = hashlib.sha256(f'{salt}:{pin}'.encode('utf-8')).hexdigest()
    return hmac.compare_digest(candidate, expected_hash)


def hash_internal_verification_code(code: str) -> str:
    return hashlib.sha256(code.encode('utf-8')).hexdigest()


def verify_internal_verification_code(code: str, code_hash: str) -> bool:
    return hash_internal_verification_code(code) == code_hash


def build_card_payload(card_id: str, token: str, internal_code: str, marker: str = 'DBGCARD1') -> str:
    return f'{marker}|{card_id}|{token}|{internal_code}'


def parse_card_payload(payload: str) -> dict[str, str]:
    parts = [item.strip() for item in payload.split('|')]
    if len(parts) != 4:
        raise ValueError('Invalid card payload format')

    marker, card_id, token, verification_code = parts
    if marker not in {'DBGCARD1', 'DBGQR1'}:
        raise ValueError('Unsupported card payload marker')

    if not card_id or not token or not verification_code:
        raise ValueError('Incomplete card payload')

    return {
        'marker': marker,
        'card_id': card_id,
        'token': token,
        'verification_code': verification_code,
    }


def _render_pdf417_data_url(payload: str) -> str | None:
    try:
        import pdf417gen  # type: ignore
    except Exception:
        return None

    codes = pdf417gen.encode(payload, columns=6, security_level=4)
    image = pdf417gen.render_image(codes, scale=2, ratio=3)
    buffer = BytesIO()
    image.save(buffer, format='PNG')
    return f"data:image/png;base64,{base64.b64encode(buffer.getvalue()).decode('ascii')}"


def _render_qr_data_url(payload: str) -> str | None:
    try:
        import qrcode  # type: ignore
    except Exception:
        return None

    image = qrcode.make(payload)
    buffer = BytesIO()
    image.save(buffer, format='PNG')
    return f"data:image/png;base64,{base64.b64encode(buffer.getvalue()).decode('ascii')}"


def build_card_artifacts(
    card_id: str,
    token: str,
    include_qr_code: bool,
) -> dict[str, Any]:
    internal_code = generate_internal_verification_code()
    pdf417_payload = build_card_payload(card_id, token, internal_code, marker='DBGCARD1')
    qr_payload = build_card_payload(card_id, token, internal_code, marker='DBGQR1') if include_qr_code else None

    return {
        'internal_verification_code': internal_code,
        'internal_verification_code_hash': hash_internal_verification_code(internal_code),
        'pdf417_payload': pdf417_payload,
        'qr_payload': qr_payload,
        'pdf417_image_data_url': _render_pdf417_data_url(pdf417_payload),
        'qr_image_data_url': _render_qr_data_url(qr_payload) if qr_payload else None,
    }


def serialize_access_card(card: AccessCard) -> dict[str, Any]:
    return {
        'id': card.id,
        'card_id': card.card_id,
        'token': card.token,
        'has_qr_code': bool(card.qr_payload),
        'status': card.status,
        'registration_id': card.registration_id,
        'replacement_for_card_id': card.replacement_for_card_id,
        'replaced_by_card_id': card.replaced_by_card_id,
        'last_scanned_at': card.last_scanned_at,
        'activated_by': card.activated_by,
        'activated_at': card.activated_at,
        'admin_note': card.admin_note,
        'created_at': card.created_at,
        'updated_at': card.updated_at,
    }


def card_status_validation_message(card_status: CardStatus) -> tuple[bool, str]:
    if card_status == CardStatus.ACTIVE:
        return True, 'Card is valid. Enter PIN to continue.'
    if card_status == CardStatus.UNREGISTERED:
        return False, 'Card is unregistered. Activate it with Darcbugs staff first.'
    if card_status == CardStatus.BLOCKED:
        return False, 'Card is blocked. Contact Darcbugs support.'
    if card_status == CardStatus.DISABLED:
        return False, 'Card is disabled. Contact Darcbugs support.'
    if card_status == CardStatus.LOST:
        return False, 'Card has been reported lost.'
    return False, 'Card is invalid. Contact Darcbugs.'


def is_card_usable_for_scan(card: AccessCard) -> bool:
    return card.status in {CardStatus.ACTIVE, CardStatus.UNREGISTERED}
