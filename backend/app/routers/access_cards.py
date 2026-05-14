from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_admin_token, require_roles
from ..events import publish_event
from ..models import (
    AccessCard,
    AccessCardScanLog,
    CardStatus,
    ScanChannel,
    StaffRole,
    StudentRegistration,
)
from ..schemas import (
    AccessCardActivateRequest,
    AccessCardCreateRequest,
    AccessCardCreateResponse,
    AccessCardRead,
    AccessCardReplaceRequest,
    AccessCardScanLogRead,
    AccessCardScanValidateRequest,
    AccessCardScanValidationResponse,
    AccessCardStatusUpdateRequest,
)
from ..services import (
    build_card_artifacts,
    card_status_validation_message,
    generate_access_card_id,
    generate_access_card_token,
    parse_card_payload,
    serialize_access_card,
    verify_internal_verification_code,
)

router = APIRouter(prefix='/cards', tags=['access-cards'])
admin_router = APIRouter(
    prefix='/admin/cards',
    tags=['admin-access-cards'],
    dependencies=[Depends(require_admin_token)],
)


def _generate_unique_card_id(db: Session) -> str:
    for _ in range(10):
        card_id = generate_access_card_id()
        exists = db.execute(select(AccessCard.id).where(AccessCard.card_id == card_id)).scalar_one_or_none()
        if not exists:
            return card_id
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail='Unable to generate unique card ID')


def _generate_unique_token(db: Session) -> str:
    for _ in range(10):
        token = generate_access_card_token()
        exists = db.execute(select(AccessCard.id).where(AccessCard.token == token)).scalar_one_or_none()
        if not exists:
            return token
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail='Unable to generate unique card token')


def _get_card_or_404(db: Session, card_id: str) -> AccessCard:
    card = db.execute(select(AccessCard).where(AccessCard.card_id == card_id)).scalar_one_or_none()
    if not card:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Access card not found')
    return card


def _log_scan(
    db: Session,
    *,
    card: AccessCard | None,
    scanned_card_id: str | None,
    scanned_token: str | None,
    scan_channel: ScanChannel,
    scanner_ref: str | None,
    is_valid: bool,
    message: str,
    status_at_scan: CardStatus | None,
) -> None:
    log = AccessCardScanLog(
        card_pk=card.id if card else None,
        scanned_card_id=scanned_card_id,
        scanned_token=scanned_token,
        scan_channel=scan_channel,
        scanner_ref=scanner_ref,
        is_valid=is_valid,
        card_status_at_scan=status_at_scan,
        message=message,
    )
    db.add(log)


@admin_router.post('/', response_model=AccessCardCreateResponse, status_code=status.HTTP_201_CREATED)
def create_access_card(
    payload: AccessCardCreateRequest,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    card_id = _generate_unique_card_id(db)
    token = _generate_unique_token(db)
    artifacts = build_card_artifacts(card_id=card_id, token=token, include_qr_code=payload.include_qr_code)

    card = AccessCard(
        card_id=card_id,
        token=token,
        internal_verification_code_hash=artifacts['internal_verification_code_hash'],
        pdf417_payload=artifacts['pdf417_payload'],
        qr_payload=artifacts['qr_payload'],
        status=CardStatus.UNREGISTERED,
        admin_note=payload.note,
    )

    db.add(card)
    db.commit()
    db.refresh(card)
    publish_event(
        'access_card.created',
        {
            'card_id': card.card_id,
            'status': card.status.value,
            'has_qr_code': card.qr_payload is not None,
        },
    )

    return AccessCardCreateResponse(
        card=AccessCardRead.model_validate(serialize_access_card(card)),
        pdf417_payload=artifacts['pdf417_payload'],
        qr_payload=artifacts['qr_payload'],
        internal_verification_code=artifacts['internal_verification_code'],
        pdf417_image_data_url=artifacts['pdf417_image_data_url'],
        qr_image_data_url=artifacts['qr_image_data_url'],
    )


@admin_router.get('/', response_model=list[AccessCardRead])
def list_access_cards(
    status_filter: CardStatus | None = Query(default=None),
    registration_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = select(AccessCard).order_by(AccessCard.created_at.desc())

    if status_filter is not None:
        query = query.where(AccessCard.status == status_filter)

    if registration_id is not None:
        query = query.where(AccessCard.registration_id == registration_id)

    cards = db.execute(query).scalars().all()
    return [AccessCardRead.model_validate(serialize_access_card(card)) for card in cards]


@admin_router.get('/{card_id}', response_model=AccessCardRead)
def get_access_card(card_id: str, db: Session = Depends(get_db)):
    card = _get_card_or_404(db, card_id)
    return AccessCardRead.model_validate(serialize_access_card(card))


@admin_router.post('/{card_id}/activate', response_model=AccessCardRead)
def activate_access_card(
    card_id: str,
    payload: AccessCardActivateRequest,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    card = _get_card_or_404(db, card_id)

    if card.status == CardStatus.LOST:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Lost cards cannot be activated')

    if payload.registration_id is not None:
        registration = db.get(StudentRegistration, payload.registration_id)
        if registration is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Registration record not found')
        card.registration_id = registration.id

    card.status = CardStatus.ACTIVE
    card.activated_by = payload.reviewed_by
    card.activated_at = datetime.now(timezone.utc)
    card.admin_note = payload.note

    db.add(card)
    db.commit()
    db.refresh(card)
    publish_event(
        'access_card.activated',
        {
            'card_id': card.card_id,
            'registration_id': card.registration_id,
            'activated_by': payload.reviewed_by,
        },
    )

    return AccessCardRead.model_validate(serialize_access_card(card))


@admin_router.post('/{card_id}/status', response_model=AccessCardRead)
def update_access_card_status(
    card_id: str,
    payload: AccessCardStatusUpdateRequest,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    card = _get_card_or_404(db, card_id)

    card.status = payload.status
    card.admin_note = payload.note

    if payload.status == CardStatus.ACTIVE:
        card.activated_by = payload.reviewed_by
        card.activated_at = datetime.now(timezone.utc)

    db.add(card)
    db.commit()
    db.refresh(card)
    publish_event(
        'access_card.status_updated',
        {
            'card_id': card.card_id,
            'status': card.status.value,
            'reviewed_by': payload.reviewed_by,
        },
    )

    return AccessCardRead.model_validate(serialize_access_card(card))


@admin_router.post('/{card_id}/replace', response_model=AccessCardCreateResponse)
def replace_access_card(
    card_id: str,
    payload: AccessCardReplaceRequest,
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.VERIFICATION_OFFICER)),
):
    old_card = _get_card_or_404(db, card_id)

    new_card_id = _generate_unique_card_id(db)
    new_token = _generate_unique_token(db)
    artifacts = build_card_artifacts(
        card_id=new_card_id,
        token=new_token,
        include_qr_code=payload.include_qr_code,
    )

    new_card = AccessCard(
        card_id=new_card_id,
        token=new_token,
        internal_verification_code_hash=artifacts['internal_verification_code_hash'],
        pdf417_payload=artifacts['pdf417_payload'],
        qr_payload=artifacts['qr_payload'],
        status=CardStatus.UNREGISTERED,
        registration_id=old_card.registration_id,
        replacement_for_card_id=old_card.id,
        admin_note=payload.reason,
    )

    db.add(new_card)
    db.flush()

    old_card.status = CardStatus.LOST
    old_card.replaced_by_card_id = new_card.id
    old_card.admin_note = payload.reason

    db.add(old_card)
    db.add(new_card)
    db.commit()
    db.refresh(new_card)
    publish_event(
        'access_card.replaced',
        {
            'old_card_id': old_card.card_id,
            'new_card_id': new_card.card_id,
            'registration_id': new_card.registration_id,
        },
    )

    return AccessCardCreateResponse(
        card=AccessCardRead.model_validate(serialize_access_card(new_card)),
        pdf417_payload=artifacts['pdf417_payload'],
        qr_payload=artifacts['qr_payload'],
        internal_verification_code=artifacts['internal_verification_code'],
        pdf417_image_data_url=artifacts['pdf417_image_data_url'],
        qr_image_data_url=artifacts['qr_image_data_url'],
    )


@admin_router.get('/{card_id}/scans', response_model=list[AccessCardScanLogRead])
def list_access_card_scan_history(
    card_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    card = _get_card_or_404(db, card_id)

    logs = db.execute(
        select(AccessCardScanLog)
        .where(AccessCardScanLog.card_pk == card.id)
        .order_by(AccessCardScanLog.created_at.desc())
        .limit(limit)
    ).scalars().all()

    return [AccessCardScanLogRead.model_validate(log) for log in logs]


@router.post('/validate', response_model=AccessCardScanValidationResponse)
def validate_access_card(
    payload: AccessCardScanValidateRequest,
    db: Session = Depends(get_db),
):
    scanned_card_id: str | None = None
    scanned_token: str | None = None

    try:
        parsed = parse_card_payload(payload.payload)
        scanned_card_id = parsed['card_id']
        scanned_token = parsed['token']
        verification_code = parsed['verification_code']
    except ValueError as exc:
        _log_scan(
            db,
            card=None,
            scanned_card_id=None,
            scanned_token=None,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=str(exc),
            status_at_scan=None,
        )
        db.commit()
        return AccessCardScanValidationResponse(
            is_valid=False,
            message=str(exc),
            card_id=None,
            status=None,
            last_scanned_at=None,
        )

    card = db.execute(
        select(AccessCard).where(
            AccessCard.card_id == scanned_card_id,
            AccessCard.token == scanned_token,
        )
    ).scalar_one_or_none()

    if card is None:
        message = 'Card token was not recognized by backend validation.'
        _log_scan(
            db,
            card=None,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=message,
            status_at_scan=None,
        )
        db.commit()
        return AccessCardScanValidationResponse(
            is_valid=False,
            message=message,
            card_id=scanned_card_id,
            status=None,
            last_scanned_at=None,
        )

    if not verify_internal_verification_code(verification_code, card.internal_verification_code_hash):
        message = 'Internal verification code mismatch.'
        _log_scan(
            db,
            card=card,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=message,
            status_at_scan=card.status,
        )
        card.last_scanned_at = datetime.now(timezone.utc)
        db.add(card)
        db.commit()

        return AccessCardScanValidationResponse(
            is_valid=False,
            message=message,
            card_id=card.card_id,
            status=card.status,
            last_scanned_at=card.last_scanned_at,
        )

    is_valid, message = card_status_validation_message(card.status)
    card.last_scanned_at = datetime.now(timezone.utc)

    _log_scan(
        db,
        card=card,
        scanned_card_id=scanned_card_id,
        scanned_token=scanned_token,
        scan_channel=payload.scan_channel,
        scanner_ref=payload.scanner_ref,
        is_valid=is_valid,
        message=message,
        status_at_scan=card.status,
    )

    db.add(card)
    db.commit()

    return AccessCardScanValidationResponse(
        is_valid=is_valid,
        message=message,
        card_id=card.card_id,
        status=card.status,
        last_scanned_at=card.last_scanned_at,
    )
