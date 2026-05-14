from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..events import publish_event
from ..models import PaymentStatus, PaymentTransaction, PaymentTransactionStatus, StudentRegistration
from ..paystack import (
    PaystackError,
    initialize_transaction,
    verify_paystack_signature,
    verify_transaction,
)
from ..paystack_schemas import (
    PaystackInitializeRequest,
    PaystackInitializeResponse,
    PaystackVerifyResponse,
    PaystackWebhookAck,
)
from ..config import settings
from ..services import create_payment_reference, refresh_verification_status

router = APIRouter(prefix='/payments', tags=['payments'])
REGISTRATION_FEE_NGN = 500


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_paystack_paid_at(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None

    normalized = value.strip().replace('Z', '+00:00')
    try:
        return datetime.fromisoformat(normalized)
    except ValueError:
        return None


def _find_transaction_by_reference(db: Session, reference: str) -> PaymentTransaction | None:
    return db.execute(
        select(PaymentTransaction).where(PaymentTransaction.reference == reference)
    ).scalar_one_or_none()


def _apply_paystack_transaction_status(
    *,
    db: Session,
    transaction: PaymentTransaction,
    paystack_status: str,
) -> None:
    registration = db.get(StudentRegistration, transaction.registration_id)
    if registration is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration not found for payment reference.')

    normalized = paystack_status.strip().lower()
    if normalized == 'success':
        transaction.status = PaymentTransactionStatus.PAID
        registration.payment_status = PaymentStatus.PAID
        registration.payment_reference = transaction.reference
    elif normalized in {'abandoned', 'failed', 'reversed'}:
        transaction.status = PaymentTransactionStatus.FAILED
        registration.payment_status = PaymentStatus.FAILED
    else:
        transaction.status = PaymentTransactionStatus.INITIATED
        registration.payment_status = PaymentStatus.PENDING

    refresh_verification_status(registration)
    db.add(transaction)
    db.add(registration)


@router.post('/paystack/initialize', response_model=PaystackInitializeResponse)
async def paystack_initialize(
    payload: PaystackInitializeRequest,
    db: Session = Depends(get_db),
):
    registration = db.get(StudentRegistration, payload.registration_id)
    if registration is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration not found.')

    amount = REGISTRATION_FEE_NGN
    if payload.amount_ngn != amount:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Registration fee is fixed at ₦500.')

    reference = create_payment_reference()
    transaction = PaymentTransaction(
        registration_id=registration.id,
        provider='paystack',
        reference=reference,
        amount_ngn=amount,
        status=PaymentTransactionStatus.INITIATED,
    )

    registration.registration_fee_ngn = REGISTRATION_FEE_NGN
    registration.payment_status = PaymentStatus.PENDING
    refresh_verification_status(registration)

    db.add(transaction)
    db.add(registration)
    db.commit()

    try:
        paystack_response = await initialize_transaction(
            email=payload.email,
            amount_kobo=amount * 100,
            reference=reference,
            callback_url=payload.callback_url or settings.paystack_callback_url,
            metadata={
                'registration_id': registration.id,
                'matric_number': registration.matric_number,
            },
        )
    except PaystackError as exc:
        transaction.status = PaymentTransactionStatus.FAILED
        registration.payment_status = PaymentStatus.FAILED
        refresh_verification_status(registration)
        db.add(transaction)
        db.add(registration)
        db.commit()
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    data = paystack_response.get('data') or {}

    publish_event(
        'payment.paystack.initialized',
        {
            'registration_id': registration.id,
            'reference': reference,
            'amount_ngn': amount,
        },
    )

    return PaystackInitializeResponse(
        registration_id=registration.id,
        reference=reference,
        amount_ngn=amount,
        provider='paystack',
        authorization_url=str(data.get('authorization_url') or ''),
        access_code=str(data.get('access_code') or ''),
    )


@router.get('/paystack/verify/{reference}', response_model=PaystackVerifyResponse)
async def paystack_verify(reference: str, db: Session = Depends(get_db)):
    transaction = _find_transaction_by_reference(db, reference)
    if transaction is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Payment reference not found.')

    try:
        paystack_response = await verify_transaction(reference)
    except PaystackError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc

    data = paystack_response.get('data') or {}
    paystack_status = str(data.get('status') or 'pending')
    paid_at = _parse_paystack_paid_at(data.get('paid_at'))

    _apply_paystack_transaction_status(db=db, transaction=transaction, paystack_status=paystack_status)
    db.commit()

    registration = db.get(StudentRegistration, transaction.registration_id)
    if registration is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration not found.')

    publish_event(
        'payment.paystack.verified',
        {
            'registration_id': registration.id,
            'reference': reference,
            'status': paystack_status,
        },
    )

    return PaystackVerifyResponse(
        registration_id=registration.id,
        reference=transaction.reference,
        payment_status=registration.payment_status,
        verification_status=registration.verification_status.value,
        paid_at=paid_at,
    )


@router.post('/paystack/webhook', response_model=PaystackWebhookAck)
async def paystack_webhook(
    request: Request,
    x_paystack_signature: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    if not verify_paystack_signature(raw_body, x_paystack_signature):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Invalid Paystack signature.')

    try:
        payload = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Invalid JSON payload.') from exc

    event = str(payload.get('event') or '')
    data = payload.get('data') or {}
    reference = str(data.get('reference') or '').strip()
    paystack_status = str(data.get('status') or 'pending')

    if reference:
        transaction = _find_transaction_by_reference(db, reference)
        if transaction is not None:
            _apply_paystack_transaction_status(db=db, transaction=transaction, paystack_status=paystack_status)
            db.commit()
            publish_event(
                'payment.paystack.webhook',
                {
                    'reference': reference,
                    'event': event,
                    'status': paystack_status,
                },
            )

    return PaystackWebhookAck(status='ok', message='Webhook processed.')
