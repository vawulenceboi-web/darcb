from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_admin_token, require_roles
from ..events import publish_event
from ..models import (
    RestrictionRequest,
    RestrictionRequestStatus,
    RestrictionType,
    StaffRole,
    StudentRegistration,
    VerificationStatus,
    WalletAdjustmentLog,
)
from ..schemas import (
    AdminReviewAction,
    AdminStateAction,
    RestrictionRequestRead,
    RestrictionResolveAction,
    StudentRegistrationRead,
    WalletAdjustmentLogRead,
    WalletAdjustmentRequest,
    WalletRead,
)
from ..services import create_wallet_if_missing, refresh_verification_status, serialize_registration

router = APIRouter(prefix='/admin', tags=['admin'], dependencies=[Depends(require_admin_token)])


def _get_registration_or_404(db: Session, registration_id: str) -> StudentRegistration:
    registration = db.get(StudentRegistration, registration_id)
    if not registration:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration not found')
    return registration


@router.get('/registrations', response_model=list[StudentRegistrationRead])
def list_registrations(
    verification_status: VerificationStatus | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = select(StudentRegistration).order_by(StudentRegistration.created_at.desc())

    if verification_status is not None:
        query = query.where(StudentRegistration.verification_status == verification_status)

    registrations = db.execute(query).scalars().all()

    return [StudentRegistrationRead.model_validate(serialize_registration(item)) for item in registrations]


@router.get('/registrations/{registration_id}', response_model=StudentRegistrationRead)
def get_registration(registration_id: str, db: Session = Depends(get_db)):
    registration = _get_registration_or_404(db, registration_id)
    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.post('/registrations/{registration_id}/wallet/adjust', response_model=WalletRead)
def adjust_registration_wallet(
    registration_id: str,
    payload: WalletAdjustmentRequest,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.FINANCE_OFFICER)),
):
    registration = _get_registration_or_404(db, registration_id)
    wallet = create_wallet_if_missing(db, registration)

    balance_before = wallet.balance_ngn
    balance_after = balance_before + payload.delta_ngn
    if balance_after < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='Wallet balance cannot go below zero.',
        )

    wallet.balance_ngn = balance_after
    registration.admin_reviewed_by = payload.reviewed_by
    registration.admin_note = payload.reason
    registration.admin_reviewed_at = datetime.now(timezone.utc)

    adjustment = WalletAdjustmentLog(
        wallet_id=wallet.id,
        registration_id=registration.id,
        delta_ngn=payload.delta_ngn,
        balance_before_ngn=balance_before,
        balance_after_ngn=balance_after,
        reason=payload.reason,
        adjusted_by=payload.reviewed_by,
    )

    db.add(wallet)
    db.add(registration)
    db.add(adjustment)
    db.commit()
    db.refresh(wallet)
    publish_event(
        'wallet.adjusted',
        {
            'registration_id': registration.id,
            'delta_ngn': payload.delta_ngn,
            'adjusted_by': payload.reviewed_by,
            'balance_after_ngn': wallet.balance_ngn,
        },
    )

    return WalletRead.model_validate(wallet)


@router.get('/wallet-adjustments', response_model=list[WalletAdjustmentLogRead])
def list_wallet_adjustments(
    registration_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.FINANCE_OFFICER)),
):
    query = select(WalletAdjustmentLog).order_by(WalletAdjustmentLog.created_at.desc())
    if registration_id:
        query = query.where(WalletAdjustmentLog.registration_id == registration_id)
    logs = db.execute(query).scalars().all()
    return [WalletAdjustmentLogRead.model_validate(item) for item in logs]


@router.post('/registrations/{registration_id}/approve', response_model=StudentRegistrationRead)
def approve_registration(
    registration_id: str,
    payload: AdminReviewAction,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    registration = _get_registration_or_404(db, registration_id)

    if registration.verification_status != VerificationStatus.PENDING_ADMIN_APPROVAL:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='Registration is not ready for admin approval.',
        )

    registration.verification_status = VerificationStatus.APPROVED
    registration.account_active = True
    registration.restricted = False
    registration.deactivated = False
    registration.admin_reviewed_by = payload.reviewed_by
    registration.admin_note = payload.note
    registration.admin_reviewed_at = datetime.now(timezone.utc)

    create_wallet_if_missing(db, registration)

    db.add(registration)
    db.commit()
    db.refresh(registration)
    publish_event(
        'registration.approved',
        {
            'registration_id': registration.id,
            'reviewed_by': payload.reviewed_by,
        },
    )

    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.post('/registrations/{registration_id}/reject', response_model=StudentRegistrationRead)
def reject_registration(
    registration_id: str,
    payload: AdminReviewAction,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    registration = _get_registration_or_404(db, registration_id)

    registration.verification_status = VerificationStatus.REJECTED
    registration.account_active = False
    registration.admin_reviewed_by = payload.reviewed_by
    registration.admin_note = payload.note
    registration.admin_reviewed_at = datetime.now(timezone.utc)

    db.add(registration)
    db.commit()
    db.refresh(registration)
    publish_event(
        'registration.rejected',
        {
            'registration_id': registration.id,
            'reviewed_by': payload.reviewed_by,
        },
    )

    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.post('/registrations/{registration_id}/state', response_model=StudentRegistrationRead)
def update_registration_state(
    registration_id: str,
    payload: AdminStateAction,
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.VERIFICATION_OFFICER,
            StaffRole.SUPPORT_OFFICER,
        )
    ),
):
    registration = _get_registration_or_404(db, registration_id)

    registration.admin_reviewed_by = payload.reviewed_by
    registration.admin_note = payload.note
    registration.admin_reviewed_at = datetime.now(timezone.utc)

    if payload.state == 'restricted':
        registration.restricted = True
        registration.deactivated = False
        registration.account_active = False
    elif payload.state == 'deactivated':
        registration.deactivated = True
        registration.restricted = False
        registration.account_active = False
    elif payload.state == 'active':
        if registration.verification_status not in {VerificationStatus.APPROVED, VerificationStatus.RESTRICTED, VerificationStatus.DEACTIVATED}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail='Only approved/restricted/deactivated accounts can be reactivated.',
            )
        registration.restricted = False
        registration.deactivated = False
        registration.account_active = True
        registration.verification_status = VerificationStatus.APPROVED

    refresh_verification_status(registration)
    if payload.state == 'active':
        registration.verification_status = VerificationStatus.APPROVED

    db.add(registration)
    db.commit()
    db.refresh(registration)
    publish_event(
        'registration.state_changed',
        {
            'registration_id': registration.id,
            'state': payload.state,
            'reviewed_by': payload.reviewed_by,
        },
    )

    return StudentRegistrationRead.model_validate(serialize_registration(registration))


@router.get('/restriction-requests', response_model=list[RestrictionRequestRead])
def list_restriction_requests(
    request_status: RestrictionRequestStatus | None = Query(default=None),
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.VERIFICATION_OFFICER,
            StaffRole.SUPPORT_OFFICER,
        )
    ),
):
    query = select(RestrictionRequest).order_by(RestrictionRequest.created_at.desc())
    if request_status is not None:
        query = query.where(RestrictionRequest.status == request_status)

    items = db.execute(query).scalars().all()
    return [RestrictionRequestRead.model_validate(item) for item in items]


@router.post('/restriction-requests/{request_id}/resolve', response_model=RestrictionRequestRead)
def resolve_restriction_request(
    request_id: str,
    payload: RestrictionResolveAction,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    item = db.get(RestrictionRequest, request_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Restriction request not found')

    if item.status != RestrictionRequestStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Restriction request already resolved')

    registration = _get_registration_or_404(db, item.registration_id)

    item.reviewed_by = payload.reviewed_by
    item.reviewed_note = payload.note
    item.reviewed_at = datetime.now(timezone.utc)

    if payload.decision == 'approved':
        item.status = RestrictionRequestStatus.APPROVED

        if item.request_type == RestrictionType.RESTRICTION:
            registration.restricted = True
            registration.deactivated = False
            registration.account_active = False
            registration.verification_status = VerificationStatus.RESTRICTED
        else:
            registration.deactivated = True
            registration.restricted = False
            registration.account_active = False
            registration.verification_status = VerificationStatus.DEACTIVATED
    else:
        item.status = RestrictionRequestStatus.REJECTED

    registration.admin_reviewed_by = payload.reviewed_by
    registration.admin_note = payload.note
    registration.admin_reviewed_at = datetime.now(timezone.utc)

    db.add(item)
    db.add(registration)
    db.commit()
    db.refresh(item)
    publish_event(
        'registration.restriction_resolved',
        {
            'registration_id': registration.id,
            'request_id': item.id,
            'decision': payload.decision,
            'reviewed_by': payload.reviewed_by,
        },
    )

    return RestrictionRequestRead.model_validate(item)
