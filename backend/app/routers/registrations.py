from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..events import publish_event
from ..live_camera_verification import apply_live_camera_verification
from ..models import (
    PaymentStatus,
    PaymentTransaction,
    PaymentTransactionStatus,
    RegistrationCardPin,
    RestrictionRequest,
    RestrictionRequestStatus,
    StudentRegistration,
)
from ..schemas import (
    LiveCameraVerificationRequest,
    PaymentConfirmRequest,
    PaymentConfirmResponse,
    PaymentInitiateRequest,
    PaymentInitiateResponse,
    RestrictionRequestCreate,
    RestrictionRequestRead,
    StudentRegistrationCreate,
    StudentRegistrationRead,
    WalletRead,
)
from ..services import (
    create_payment_reference,
    hash_access_card_pin,
    refresh_verification_status,
    serialize_registration,
)

router = APIRouter(prefix='/registrations', tags=['registrations'])

REGISTRATION_FEE_NGN = 500


def _get_registration_or_404(db: Session, registration_id: str) -> StudentRegistration:
    registration = db.get(StudentRegistration, registration_id)
    if not registration:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration not found')
    return registration


@router.post('/', response_model=StudentRegistrationRead, status_code=status.HTTP_201_CREATED)
def create_registration(payload: StudentRegistrationCreate, db: Session = Depends(get_db)):
    existing = db.execute(
        select(StudentRegistration).where(StudentRegistration.matric_number == payload.matric_number)
    ).scalar_one_or_none()

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail='Matric number already has an active registration profile.',
        )

    registration = StudentRegistration(**payload.model_dump(exclude={'access_card_pin'}))
    refresh_verification_status(registration)
    db.add(registration)
    db.flush()

    card_pin = RegistrationCardPin(
        registration_id=registration.id,
        pin_hash=hash_access_card_pin(payload.access_card_pin),
    )
    db.add(card_pin)
    db.commit()
    db.refresh(registration)
    publish_event(
        'registration.created',
        {
            'registration_id': registration.id,
            'matric_number': registration.matric_number,
            'verification_status': registration.verification_status.value,
        },
    )

    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.get('/{registration_id}', response_model=StudentRegistrationRead)
def get_registration(registration_id: str, db: Session = Depends(get_db)):
    registration = _get_registration_or_404(db, registration_id)
    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.post('/{registration_id}/live-verification', response_model=StudentRegistrationRead)
def submit_live_camera_verification(
    registration_id: str,
    payload: LiveCameraVerificationRequest,
    db: Session = Depends(get_db),
):
    registration = _get_registration_or_404(db, registration_id)
    outcome = apply_live_camera_verification(
        registration,
        image_data_url=payload.image_data_url,
        client_blur_score=payload.client_blur_score,
        client_face_count=payload.client_face_count,
    )

    db.add(registration)
    db.commit()
    db.refresh(registration)
    publish_event(
        'registration.live_camera_verification_submitted',
        {
            'registration_id': registration.id,
            'kyc_status': registration.kyc_status,
            'kyc_provider': registration.kyc_provider,
        },
    )

    if not outcome.accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=outcome.public_message or 'Photo verification failed.',
        )

    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.post('/{registration_id}/payment/initiate', response_model=PaymentInitiateResponse)
def initiate_payment(
    registration_id: str,
    payload: PaymentInitiateRequest,
    db: Session = Depends(get_db),
):
    registration = _get_registration_or_404(db, registration_id)

    amount = REGISTRATION_FEE_NGN
    if payload.amount_ngn is not None and payload.amount_ngn != REGISTRATION_FEE_NGN:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Registration fee is fixed at ₦500.')
    reference = create_payment_reference()

    transaction = PaymentTransaction(
        registration_id=registration.id,
        provider=payload.provider,
        reference=reference,
        amount_ngn=amount,
        status=PaymentTransactionStatus.INITIATED,
    )
    db.add(transaction)

    registration.registration_fee_ngn = REGISTRATION_FEE_NGN
    registration.payment_status = PaymentStatus.PENDING
    refresh_verification_status(registration)
    db.add(registration)

    db.commit()
    db.refresh(transaction)
    publish_event(
        'registration.payment_initiated',
        {
            'registration_id': registration.id,
            'reference': transaction.reference,
            'provider': transaction.provider,
            'amount_ngn': transaction.amount_ngn,
        },
    )

    return PaymentInitiateResponse(
        registration_id=registration.id,
        reference=transaction.reference,
        provider=transaction.provider,
        amount_ngn=transaction.amount_ngn,
        status=transaction.status,
    )


@router.post('/{registration_id}/payment/confirm', response_model=PaymentConfirmResponse)
def confirm_payment(
    registration_id: str,
    payload: PaymentConfirmRequest,
    db: Session = Depends(get_db),
):
    registration = _get_registration_or_404(db, registration_id)

    transaction = db.execute(
        select(PaymentTransaction).where(
            PaymentTransaction.registration_id == registration.id,
            PaymentTransaction.reference == payload.reference,
        )
    ).scalar_one_or_none()

    if not transaction:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Payment reference not found')

    if payload.status == 'paid':
        transaction.status = PaymentTransactionStatus.PAID
        registration.payment_status = PaymentStatus.PAID
        registration.payment_reference = payload.reference
    else:
        transaction.status = PaymentTransactionStatus.FAILED
        registration.payment_status = PaymentStatus.FAILED

    refresh_verification_status(registration)

    db.add(transaction)
    db.add(registration)
    db.commit()
    publish_event(
        'registration.payment_confirmed',
        {
            'registration_id': registration.id,
            'reference': payload.reference,
            'payment_status': registration.payment_status.value,
        },
    )

    return PaymentConfirmResponse(
        registration_id=registration.id,
        reference=payload.reference,
        payment_status=registration.payment_status,
        verification_status=registration.verification_status,
    )


@router.post('/{registration_id}/restriction-requests', response_model=RestrictionRequestRead, status_code=status.HTTP_201_CREATED)
def request_account_restriction(
    registration_id: str,
    payload: RestrictionRequestCreate,
    db: Session = Depends(get_db),
):
    registration = _get_registration_or_404(db, registration_id)

    restriction_request = RestrictionRequest(
        registration_id=registration.id,
        request_type=payload.request_type,
        reason=payload.reason,
        status=RestrictionRequestStatus.PENDING,
    )

    db.add(restriction_request)
    db.commit()
    db.refresh(restriction_request)
    publish_event(
        'registration.restriction_requested',
        {
            'registration_id': registration.id,
            'request_type': payload.request_type.value,
            'request_id': restriction_request.id,
        },
    )

    return RestrictionRequestRead.model_validate(restriction_request)


@router.get('/{registration_id}/restriction-requests', response_model=list[RestrictionRequestRead])
def list_restriction_requests(registration_id: str, db: Session = Depends(get_db)):
    _get_registration_or_404(db, registration_id)

    requests = db.execute(
        select(RestrictionRequest)
        .where(RestrictionRequest.registration_id == registration_id)
        .order_by(RestrictionRequest.created_at.desc())
    ).scalars().all()

    return [RestrictionRequestRead.model_validate(item) for item in requests]


@router.get('/{registration_id}/wallet', response_model=WalletRead | None)
def get_wallet(registration_id: str, db: Session = Depends(get_db)):
    registration = _get_registration_or_404(db, registration_id)
    if registration.wallet is None:
        return None

    return WalletRead.model_validate(registration.wallet)
