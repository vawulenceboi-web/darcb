from __future__ import annotations

import hashlib
import hmac
from typing import Any

import httpx

from .config import settings

PAYSTACK_API_BASE = 'https://api.paystack.co'


class PaystackError(RuntimeError):
    pass


def is_paystack_configured() -> bool:
    return bool(settings.paystack_secret_key)


async def initialize_transaction(
    *,
    email: str,
    amount_kobo: int,
    reference: str,
    callback_url: str | None,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if not settings.paystack_secret_key:
        raise PaystackError('PAYSTACK_SECRET_KEY is not configured.')

    payload: dict[str, Any] = {
        'email': email,
        'amount': amount_kobo,
        'reference': reference,
    }
    if callback_url:
        payload['callback_url'] = callback_url
    if metadata:
        payload['metadata'] = metadata

    headers = {
        'Authorization': f'Bearer {settings.paystack_secret_key}',
        'Content-Type': 'application/json',
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.post(f'{PAYSTACK_API_BASE}/transaction/initialize', json=payload, headers=headers)

    if response.status_code >= 400:
        raise PaystackError(f'Paystack initialize failed: {response.text}')

    data = response.json()
    if not data.get('status'):
        raise PaystackError(data.get('message') or 'Paystack initialize failed.')

    return data


async def verify_transaction(reference: str) -> dict[str, Any]:
    if not settings.paystack_secret_key:
        raise PaystackError('PAYSTACK_SECRET_KEY is not configured.')

    headers = {
        'Authorization': f'Bearer {settings.paystack_secret_key}',
        'Content-Type': 'application/json',
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(f'{PAYSTACK_API_BASE}/transaction/verify/{reference}', headers=headers)

    if response.status_code >= 400:
        raise PaystackError(f'Paystack verify failed: {response.text}')

    data = response.json()
    if not data.get('status'):
        raise PaystackError(data.get('message') or 'Paystack verify failed.')

    return data


def verify_paystack_signature(raw_body: bytes, signature: str | None) -> bool:
    secret = settings.paystack_webhook_secret or settings.paystack_secret_key
    if not secret:
        return False
    if not signature:
        return False

    digest = hmac.new(
        secret.encode('utf-8'),
        raw_body,
        hashlib.sha512,
    ).hexdigest()
    return hmac.compare_digest(digest, signature)
