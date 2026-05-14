from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import require_admin_token, require_roles
from ..events import publish_event
from ..models import (
    AccessCard,
    AccessCardScanLog,
    CardStatus,
    PenaltyStatus,
    PowerBankRental,
    PowerBankUnit,
    PowerBankUnitStatus,
    RentalIncident,
    RentalIncidentType,
    RentalNotification,
    RentalPenalty,
    RentalPenaltyEvent,
    RentalStatus,
    ReturnCondition,
    ScanChannel,
    StaffRole,
    StudentRegistration,
    VerificationStatus,
)
from ..rental_automation import process_rental_automation_cycle
from ..schemas import (
    RentalAutomationRunResponse,
    PowerBankRentalRead,
    PowerBankUnitCreateRequest,
    PowerBankUnitRead,
    PowerBankUnitStatusUpdateRequest,
    RentalDashboardRead,
    RentalEligibilityCheckRequest,
    RentalEligibilityCheckResponse,
    RentalIncidentRead,
    RentalNotificationRead,
    RentalPenaltyRead,
    RentalPenaltyEventRead,
    ReportRentalIncidentRequest,
    ReturnRentalRequest,
    StartRentalRequest,
)
from ..services import parse_card_payload, verify_access_card_pin, verify_internal_verification_code

router = APIRouter(prefix='/rentals', tags=['power-bank-rentals'])
admin_router = APIRouter(
    prefix='/admin/rentals',
    tags=['admin-power-bank-rentals'],
    dependencies=[Depends(require_admin_token)],
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _compute_overdue_minutes(rental: PowerBankRental, ref_time: datetime | None = None) -> int:
    comparison_time = rental.returned_at or ref_time or _now()
    if comparison_time <= rental.due_at:
        return 0
    return int((comparison_time - rental.due_at).total_seconds() // 60)


def _serialize_rental(rental: PowerBankRental, ref_time: datetime | None = None) -> PowerBankRentalRead:
    reference = ref_time or _now()
    overdue_minutes = _compute_overdue_minutes(rental, ref_time=ref_time)
    is_overdue = overdue_minutes > 0 and rental.status in {RentalStatus.ACTIVE, RentalStatus.OVERDUE}
    countdown_seconds = int((rental.due_at - reference).total_seconds())
    return PowerBankRentalRead(
        id=rental.id,
        registration_id=rental.registration_id,
        card_pk=rental.card_pk,
        power_bank_unit_id=rental.power_bank_unit_id,
        power_bank_unit_code=rental.power_bank_unit.unit_code,
        status=rental.status,
        started_at=rental.started_at,
        due_at=rental.due_at,
        returned_at=rental.returned_at,
        last_status_at=rental.last_status_at,
        base_fee_ngn=rental.base_fee_ngn,
        late_fee_per_hour_ngn=rental.late_fee_per_hour_ngn,
        late_fee_deducted_ngn=rental.late_fee_deducted_ngn,
        total_deducted_ngn=rental.total_deducted_ngn,
        return_condition=rental.return_condition,
        notes=rental.notes,
        is_overdue=is_overdue,
        overdue_minutes=overdue_minutes,
        countdown_seconds=countdown_seconds,
        created_at=rental.created_at,
        updated_at=rental.updated_at,
    )


def _serialize_power_bank_unit(unit: PowerBankUnit) -> PowerBankUnitRead:
    return PowerBankUnitRead(
        id=unit.id,
        unit_code=unit.unit_code,
        model_name=unit.model_name,
        capacity_mah=unit.capacity_mah,
        status=unit.status,
        battery_health_percent=unit.battery_health_percent,
        notes=unit.notes,
        created_at=unit.created_at,
        updated_at=unit.updated_at,
    )


def _outstanding_penalties_ngn(db: Session, registration_id: str) -> int:
    amount = db.execute(
        select(func.coalesce(func.sum(RentalPenalty.amount_ngn), 0)).where(
            RentalPenalty.registration_id == registration_id,
            RentalPenalty.status == PenaltyStatus.OUTSTANDING,
        )
    ).scalar_one()
    return int(amount or 0)


def _count_active_rentals(db: Session, registration_id: str) -> int:
    count = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(
            PowerBankRental.registration_id == registration_id,
            PowerBankRental.status.in_([RentalStatus.ACTIVE, RentalStatus.OVERDUE]),
        )
    ).scalar_one()
    return int(count)


def _refresh_overdue_rentals(db: Session) -> int:
    now = _now()
    active_rentals = db.execute(
        select(PowerBankRental).where(
            PowerBankRental.status == RentalStatus.ACTIVE,
            PowerBankRental.due_at < now,
        )
    ).scalars().all()

    for rental in active_rentals:
        rental.status = RentalStatus.OVERDUE
        rental.last_status_at = now
        db.add(rental)

    if active_rentals:
        db.flush()

    return len(active_rentals)


def _resolve_card_from_payload(
    db: Session,
    payload: str,
) -> tuple[AccessCard | None, str | None, str | None, str]:
    try:
        parsed = parse_card_payload(payload)
    except ValueError as exc:
        return None, None, None, str(exc)

    scanned_card_id = parsed['card_id']
    scanned_token = parsed['token']
    verification_code = parsed['verification_code']

    card = db.execute(
        select(AccessCard).where(
            AccessCard.card_id == scanned_card_id,
            AccessCard.token == scanned_token,
        )
    ).scalar_one_or_none()

    if card is None:
        return None, scanned_card_id, scanned_token, 'Card token was not recognized by backend validation.'

    if not verify_internal_verification_code(verification_code, card.internal_verification_code_hash):
        return card, scanned_card_id, scanned_token, 'Internal verification code mismatch.'

    return card, scanned_card_id, scanned_token, 'Card payload verified.'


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


def _evaluate_eligibility(db: Session, card: AccessCard | None) -> RentalEligibilityCheckResponse:
    if card is None:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Card scan failed.',
            registration_id=None,
            card_id=None,
            verification_status=None,
            wallet_balance_ngn=None,
            active_rentals=0,
            outstanding_penalties_ngn=0,
            blocked_account=False,
            requires_card_pin=False,
        )

    registration = card.registration
    if registration is None:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Card is not linked to a registered student account.',
            registration_id=None,
            card_id=card.card_id,
            verification_status=None,
            wallet_balance_ngn=None,
            active_rentals=0,
            outstanding_penalties_ngn=0,
            blocked_account=False,
            requires_card_pin=False,
        )

    wallet_balance = registration.wallet.balance_ngn if registration.wallet else 0
    penalties = _outstanding_penalties_ngn(db, registration.id)
    active_rentals = _count_active_rentals(db, registration.id)
    blocked_account = registration.restricted or registration.deactivated or not registration.account_active
    has_card_pin = registration.card_pin is not None

    if card.status != CardStatus.ACTIVE:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message=f'Card status is {card.status.value}; activation required.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=blocked_account,
            requires_card_pin=has_card_pin,
        )

    if blocked_account:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Account is blocked, restricted, or deactivated.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=True,
            requires_card_pin=has_card_pin,
        )

    if registration.verification_status != VerificationStatus.APPROVED:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Student verification status is not approved for rentals.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=False,
            requires_card_pin=has_card_pin,
        )

    if penalties > 0:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Outstanding penalties must be cleared before starting a new rental.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=False,
            requires_card_pin=has_card_pin,
        )

    if active_rentals > 0:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Active rental exists. Return current unit before starting another rental.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=False,
            requires_card_pin=has_card_pin,
        )

    if not has_card_pin:
        return RentalEligibilityCheckResponse(
            allowed=False,
            message='Card scan succeeded, but this account has no 4-digit card PIN yet. Contact Darcbugs staff.',
            registration_id=registration.id,
            card_id=card.card_id,
            verification_status=registration.verification_status,
            wallet_balance_ngn=wallet_balance,
            active_rentals=active_rentals,
            outstanding_penalties_ngn=penalties,
            blocked_account=False,
            requires_card_pin=False,
        )

    return RentalEligibilityCheckResponse(
        allowed=True,
        message='Card verified. Enter your 4-digit card PIN to continue rental start.',
        registration_id=registration.id,
        card_id=card.card_id,
        verification_status=registration.verification_status,
        wallet_balance_ngn=wallet_balance,
        active_rentals=active_rentals,
        outstanding_penalties_ngn=penalties,
        blocked_account=False,
        requires_card_pin=True,
    )


@router.post('/eligibility', response_model=RentalEligibilityCheckResponse)
def check_rental_eligibility(
    payload: RentalEligibilityCheckRequest,
    db: Session = Depends(get_db),
):
    _refresh_overdue_rentals(db)

    card, scanned_card_id, scanned_token, validation_message = _resolve_card_from_payload(db, payload.scan_payload)

    if card is None:
        _log_scan(
            db,
            card=None,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=validation_message,
            status_at_scan=None,
        )
        db.commit()
        return RentalEligibilityCheckResponse(
            allowed=False,
            message=validation_message,
            registration_id=None,
            card_id=scanned_card_id,
            verification_status=None,
            wallet_balance_ngn=None,
            active_rentals=0,
            outstanding_penalties_ngn=0,
            blocked_account=False,
            requires_card_pin=False,
        )

    eligibility = _evaluate_eligibility(db, card)
    card.last_scanned_at = _now()
    db.add(card)

    _log_scan(
        db,
        card=card,
        scanned_card_id=scanned_card_id,
        scanned_token=scanned_token,
        scan_channel=payload.scan_channel,
        scanner_ref=payload.scanner_ref,
        is_valid=eligibility.allowed,
        message=eligibility.message,
        status_at_scan=card.status,
    )

    db.commit()
    return eligibility


@router.post('/start', response_model=PowerBankRentalRead, status_code=status.HTTP_201_CREATED)
def start_rental(
    payload: StartRentalRequest,
    db: Session = Depends(get_db),
):
    _refresh_overdue_rentals(db)

    card, scanned_card_id, scanned_token, validation_message = _resolve_card_from_payload(db, payload.scan_payload)
    if card is None:
        _log_scan(
            db,
            card=None,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=validation_message,
            status_at_scan=None,
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=validation_message)

    eligibility = _evaluate_eligibility(db, card)
    if not eligibility.allowed:
        _log_scan(
            db,
            card=card,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message=eligibility.message,
            status_at_scan=card.status,
        )
        card.last_scanned_at = _now()
        db.add(card)
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=eligibility.message)

    assert card.registration is not None
    registration = card.registration
    if registration.card_pin is None:
        _log_scan(
            db,
            card=card,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message='Card PIN is not configured for this account.',
            status_at_scan=card.status,
        )
        card.last_scanned_at = _now()
        db.add(card)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='Card PIN is not configured for this account. Contact Darcbugs staff.',
        )

    if not verify_access_card_pin(payload.access_card_pin, registration.card_pin.pin_hash):
        _log_scan(
            db,
            card=card,
            scanned_card_id=scanned_card_id,
            scanned_token=scanned_token,
            scan_channel=payload.scan_channel,
            scanner_ref=payload.scanner_ref,
            is_valid=False,
            message='Card payload verified but 4-digit PIN validation failed.',
            status_at_scan=card.status,
        )
        card.last_scanned_at = _now()
        db.add(card)
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Invalid 4-digit card PIN.')

    if registration.wallet is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Wallet not available for this account.')

    unit = db.execute(
        select(PowerBankUnit).where(PowerBankUnit.unit_code == payload.power_bank_unit_code)
    ).scalar_one_or_none()

    if unit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Power bank unit not found.')

    if unit.status != PowerBankUnitStatus.AVAILABLE:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'Unit is currently {unit.status.value}.')

    if registration.wallet.balance_ngn < payload.base_fee_ngn:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Insufficient wallet balance for rental start fee.')

    now = _now()
    due_at = now + timedelta(hours=payload.rental_hours)

    registration.wallet.balance_ngn -= payload.base_fee_ngn

    rental = PowerBankRental(
        registration_id=registration.id,
        card_pk=card.id,
        power_bank_unit_id=unit.id,
        status=RentalStatus.ACTIVE,
        started_at=now,
        due_at=due_at,
        last_status_at=now,
        base_fee_ngn=payload.base_fee_ngn,
        late_fee_per_hour_ngn=payload.late_fee_per_hour_ngn,
        total_deducted_ngn=payload.base_fee_ngn,
        notes=payload.note,
    )

    unit.status = PowerBankUnitStatus.RENTED
    card.last_scanned_at = now

    db.add(registration.wallet)
    db.add(unit)
    db.add(card)
    db.add(rental)

    _log_scan(
        db,
        card=card,
        scanned_card_id=scanned_card_id,
        scanned_token=scanned_token,
        scan_channel=payload.scan_channel,
        scanner_ref=payload.scanner_ref,
        is_valid=True,
        message='Rental started successfully after access-card validation.',
        status_at_scan=card.status,
    )

    db.commit()
    db.refresh(rental)
    publish_event(
        'rental.started',
        {
            'rental_id': rental.id,
            'registration_id': rental.registration_id,
            'power_bank_unit_code': unit.unit_code,
            'due_at': rental.due_at.isoformat(),
        },
    )
    return _serialize_rental(rental)


@router.post('/{rental_id}/return', response_model=PowerBankRentalRead)
def confirm_rental_return(
    rental_id: str,
    payload: ReturnRentalRequest,
    db: Session = Depends(get_db),
):
    _refresh_overdue_rentals(db)

    rental = db.get(PowerBankRental, rental_id)
    if rental is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Rental not found.')

    if rental.status not in {RentalStatus.ACTIVE, RentalStatus.OVERDUE}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Rental is not in a returnable state.')

    registration = rental.registration
    if registration.wallet is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Wallet not found for this rental account.')

    unit = rental.power_bank_unit
    now = _now()
    overdue_minutes = _compute_overdue_minutes(rental, ref_time=now)
    late_hours = (overdue_minutes + 59) // 60
    late_fee = late_hours * rental.late_fee_per_hour_ngn
    extra_due = late_fee + payload.additional_fee_ngn

    deducted = min(registration.wallet.balance_ngn, extra_due)
    registration.wallet.balance_ngn -= deducted
    outstanding = extra_due - deducted

    if outstanding > 0:
        penalty = RentalPenalty(
            registration_id=registration.id,
            rental_id=rental.id,
            amount_ngn=outstanding,
            reason=f'Outstanding deduction for rental {rental.id} return charges',
            status=PenaltyStatus.OUTSTANDING,
        )
        db.add(penalty)

    rental.late_fee_deducted_ngn = late_fee
    rental.total_deducted_ngn += deducted
    rental.returned_at = now
    rental.last_status_at = now
    rental.return_condition = payload.condition
    rental.notes = payload.note

    if payload.condition == ReturnCondition.GOOD:
        rental.status = RentalStatus.RETURNED
        unit.status = PowerBankUnitStatus.AVAILABLE
    elif payload.condition == ReturnCondition.DAMAGED:
        rental.status = RentalStatus.DAMAGED
        unit.status = PowerBankUnitStatus.DAMAGED
        incident = RentalIncident(
            rental_id=rental.id,
            incident_type=RentalIncidentType.DAMAGED,
            report_note=payload.note or 'Damage reported at return confirmation',
            reported_by=payload.confirmed_by,
        )
        db.add(incident)
    else:
        rental.status = RentalStatus.LOST
        unit.status = PowerBankUnitStatus.LOST
        incident = RentalIncident(
            rental_id=rental.id,
            incident_type=RentalIncidentType.LOST,
            report_note=payload.note or 'Loss reported at return confirmation',
            reported_by=payload.confirmed_by,
        )
        db.add(incident)

    db.add(registration.wallet)
    db.add(unit)
    db.add(rental)
    db.commit()
    db.refresh(rental)
    publish_event(
        'rental.returned',
        {
            'rental_id': rental.id,
            'registration_id': rental.registration_id,
            'status': rental.status.value,
            'return_condition': rental.return_condition.value if rental.return_condition else None,
            'returned_at': rental.returned_at.isoformat() if rental.returned_at else None,
        },
    )

    return _serialize_rental(rental, ref_time=now)


@router.get('/history/{registration_id}', response_model=list[PowerBankRentalRead])
def list_rental_history(
    registration_id: str,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    _refresh_overdue_rentals(db)

    rentals = db.execute(
        select(PowerBankRental)
        .where(PowerBankRental.registration_id == registration_id)
        .order_by(PowerBankRental.started_at.desc())
        .limit(limit)
    ).scalars().all()

    ref = _now()
    return [_serialize_rental(rental, ref_time=ref) for rental in rentals]


@router.get('/penalties/{registration_id}', response_model=list[RentalPenaltyRead])
def list_rental_penalties(
    registration_id: str,
    status_filter: PenaltyStatus | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = (
        select(RentalPenalty)
        .where(RentalPenalty.registration_id == registration_id)
        .order_by(RentalPenalty.created_at.desc())
    )
    if status_filter is not None:
        query = query.where(RentalPenalty.status == status_filter)

    penalties = db.execute(query).scalars().all()
    return [RentalPenaltyRead.model_validate(item) for item in penalties]


@router.get('/penalties/{registration_id}/history', response_model=list[RentalPenaltyEventRead])
def list_rental_penalty_history(
    registration_id: str,
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    events = db.execute(
        select(RentalPenaltyEvent)
        .where(RentalPenaltyEvent.registration_id == registration_id)
        .order_by(RentalPenaltyEvent.created_at.desc())
        .limit(limit)
    ).scalars().all()
    return [RentalPenaltyEventRead.model_validate(item) for item in events]


@router.get('/notifications/{registration_id}', response_model=list[RentalNotificationRead])
def list_rental_notifications(
    registration_id: str,
    unread_only: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    query = (
        select(RentalNotification)
        .where(RentalNotification.registration_id == registration_id)
        .order_by(RentalNotification.created_at.desc())
        .limit(limit)
    )
    if unread_only:
        query = query.where(RentalNotification.is_read.is_(False))

    notifications = db.execute(query).scalars().all()
    return [RentalNotificationRead.model_validate(item) for item in notifications]


@router.post('/notifications/{notification_id}/read', response_model=RentalNotificationRead)
def mark_rental_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
):
    notification = db.get(RentalNotification, notification_id)
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Notification not found.')

    if not notification.is_read:
        notification.is_read = True
        notification.read_at = _now()
        db.add(notification)
        db.commit()
        db.refresh(notification)

    return RentalNotificationRead.model_validate(notification)


@router.post('/{rental_id}/report-incident', response_model=RentalIncidentRead)
def report_rental_incident(
    rental_id: str,
    payload: ReportRentalIncidentRequest,
    db: Session = Depends(get_db),
):
    rental = db.get(PowerBankRental, rental_id)
    if rental is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Rental not found.')

    incident = RentalIncident(
        rental_id=rental.id,
        incident_type=payload.incident_type,
        report_note=payload.report_note,
        reported_by=payload.reported_by,
    )

    if payload.incident_type == RentalIncidentType.DAMAGED:
        rental.status = RentalStatus.DAMAGED
        rental.power_bank_unit.status = PowerBankUnitStatus.DAMAGED
        rental.last_status_at = _now()
    elif payload.incident_type == RentalIncidentType.LOST:
        rental.status = RentalStatus.LOST
        rental.power_bank_unit.status = PowerBankUnitStatus.LOST
        rental.last_status_at = _now()

    db.add(incident)
    db.add(rental)
    db.add(rental.power_bank_unit)
    db.commit()
    db.refresh(incident)
    publish_event(
        'rental.incident_reported',
        {
            'rental_id': rental.id,
            'registration_id': rental.registration_id,
            'incident_type': payload.incident_type.value,
        },
    )

    return RentalIncidentRead.model_validate(incident)


@admin_router.post('/automation/run', response_model=RentalAutomationRunResponse)
def run_automation_cycle(
    db: Session = Depends(get_db),
    _: object = Depends(require_roles(StaffRole.SUPER_ADMIN, StaffRole.RENTAL_OFFICER)),
):
    stats = process_rental_automation_cycle(db)
    db.commit()
    publish_event(
        'rental.automation_cycle_completed',
        {
            'processed_rentals': stats['processed_rentals'],
            'overdue_marked': stats['overdue_marked'],
            'late_fee_charges': stats['late_fee_charges'],
            'notifications_created': stats['notifications_created'],
        },
    )
    return RentalAutomationRunResponse(
        processed_rentals=stats['processed_rentals'],
        reminders_sent=stats['reminders_sent'],
        overdue_marked=stats['overdue_marked'],
        late_fee_charges=stats['late_fee_charges'],
        penalties_updated=stats['penalties_updated'],
        restrictions_applied=stats['restrictions_applied'],
        lost_escalations=stats['lost_escalations'],
        notifications_created=stats['notifications_created'],
        timestamp=_now(),
    )


@admin_router.post('/inventory', response_model=PowerBankUnitRead, status_code=status.HTTP_201_CREATED)
def create_power_bank_unit(
    payload: PowerBankUnitCreateRequest,
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.RENTAL_OFFICER,
            StaffRole.LOGISTICS_OFFICER,
        )
    ),
):
    existing = db.execute(
        select(PowerBankUnit).where(PowerBankUnit.unit_code == payload.unit_code)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Unit code already exists.')

    unit = PowerBankUnit(**payload.model_dump())
    db.add(unit)
    db.commit()
    db.refresh(unit)
    publish_event(
        'inventory.unit_created',
        {
            'unit_code': unit.unit_code,
            'status': unit.status.value,
        },
    )
    return _serialize_power_bank_unit(unit)


@admin_router.get('/inventory', response_model=list[PowerBankUnitRead])
def list_power_bank_units(
    status_filter: PowerBankUnitStatus | None = Query(default=None),
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.RENTAL_OFFICER,
            StaffRole.LOGISTICS_OFFICER,
            StaffRole.VIEWER,
        )
    ),
):
    query = select(PowerBankUnit).order_by(PowerBankUnit.created_at.asc())
    if status_filter is not None:
        query = query.where(PowerBankUnit.status == status_filter)

    units = db.execute(query).scalars().all()
    return [_serialize_power_bank_unit(unit) for unit in units]


@admin_router.post('/inventory/{unit_code}/status', response_model=PowerBankUnitRead)
def update_power_bank_unit_status(
    unit_code: str,
    payload: PowerBankUnitStatusUpdateRequest,
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.RENTAL_OFFICER,
            StaffRole.LOGISTICS_OFFICER,
        )
    ),
):
    unit = db.execute(select(PowerBankUnit).where(PowerBankUnit.unit_code == unit_code)).scalar_one_or_none()
    if unit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Power bank unit not found.')

    unit.status = payload.status
    unit.notes = payload.notes
    db.add(unit)
    db.commit()
    db.refresh(unit)
    publish_event(
        'inventory.unit_status_updated',
        {
            'unit_code': unit.unit_code,
            'status': unit.status.value,
        },
    )

    return _serialize_power_bank_unit(unit)


@admin_router.get('/history', response_model=list[PowerBankRentalRead])
def list_all_rentals(
    registration_id: str | None = Query(default=None),
    status_filter: RentalStatus | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.RENTAL_OFFICER,
            StaffRole.SUPPORT_OFFICER,
            StaffRole.VIEWER,
        )
    ),
):
    _refresh_overdue_rentals(db)

    query = select(PowerBankRental).order_by(PowerBankRental.started_at.desc()).limit(limit)
    if registration_id is not None:
        query = query.where(PowerBankRental.registration_id == registration_id)
    if status_filter is not None:
        query = query.where(PowerBankRental.status == status_filter)

    rentals = db.execute(query).scalars().all()
    now = _now()
    return [_serialize_rental(rental, ref_time=now) for rental in rentals]


@admin_router.get('/dashboard', response_model=RentalDashboardRead)
def get_rental_dashboard(
    db: Session = Depends(get_db),
    _: object = Depends(
        require_roles(
            StaffRole.SUPER_ADMIN,
            StaffRole.RENTAL_OFFICER,
            StaffRole.FINANCE_OFFICER,
            StaffRole.VIEWER,
        )
    ),
):
    _refresh_overdue_rentals(db)

    today = _now().date()
    start_of_day = datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc)

    active_rentals = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(PowerBankRental.status.in_([RentalStatus.ACTIVE, RentalStatus.OVERDUE]))
    ).scalar_one()

    overdue_rentals = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(PowerBankRental.status == RentalStatus.OVERDUE)
    ).scalar_one()

    returned_today = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(
            PowerBankRental.returned_at.is_not(None),
            PowerBankRental.returned_at >= start_of_day,
            PowerBankRental.status == RentalStatus.RETURNED,
        )
    ).scalar_one()

    damaged_or_lost_today = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(
            PowerBankRental.returned_at.is_not(None),
            PowerBankRental.returned_at >= start_of_day,
            PowerBankRental.status.in_([RentalStatus.DAMAGED, RentalStatus.LOST]),
        )
    ).scalar_one()

    outstanding_penalties = db.execute(
        select(func.coalesce(func.sum(RentalPenalty.amount_ngn), 0)).where(RentalPenalty.status == PenaltyStatus.OUTSTANDING)
    ).scalar_one()

    late_fees_collected = db.execute(
        select(func.coalesce(func.sum(PowerBankRental.late_fee_deducted_ngn), 0))
    ).scalar_one()

    inventory_total = db.execute(select(func.count()).select_from(PowerBankUnit)).scalar_one()
    inventory_available = db.execute(
        select(func.count()).select_from(PowerBankUnit).where(PowerBankUnit.status == PowerBankUnitStatus.AVAILABLE)
    ).scalar_one()
    inventory_rented = db.execute(
        select(func.count()).select_from(PowerBankUnit).where(PowerBankUnit.status == PowerBankUnitStatus.RENTED)
    ).scalar_one()
    inventory_damaged = db.execute(
        select(func.count()).select_from(PowerBankUnit).where(PowerBankUnit.status == PowerBankUnitStatus.DAMAGED)
    ).scalar_one()
    inventory_lost = db.execute(
        select(func.count()).select_from(PowerBankUnit).where(PowerBankUnit.status == PowerBankUnitStatus.LOST)
    ).scalar_one()

    recent = db.execute(
        select(PowerBankRental).order_by(PowerBankRental.started_at.desc()).limit(15)
    ).scalars().all()

    now = _now()
    return RentalDashboardRead(
        active_rentals=int(active_rentals),
        overdue_rentals=int(overdue_rentals),
        returned_today=int(returned_today),
        damaged_or_lost_today=int(damaged_or_lost_today),
        outstanding_penalties_ngn=int(outstanding_penalties or 0),
        late_fees_collected_ngn=int(late_fees_collected or 0),
        inventory_total=int(inventory_total),
        inventory_available=int(inventory_available),
        inventory_rented=int(inventory_rented),
        inventory_damaged=int(inventory_damaged),
        inventory_lost=int(inventory_lost),
        recent_rentals=[_serialize_rental(rental, ref_time=now) for rental in recent],
    )
