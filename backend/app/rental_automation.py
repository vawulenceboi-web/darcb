from __future__ import annotations

from datetime import datetime, timezone
import threading

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .db import SessionLocal
from .models import (
    PenaltyStatus,
    PowerBankRental,
    PowerBankUnitStatus,
    RentalIncident,
    RentalIncidentType,
    RentalNotification,
    RentalNotificationCategory,
    RentalPenalty,
    RentalPenaltyEvent,
    RentalStatus,
    StudentRegistration,
    VerificationStatus,
    WalletAdjustmentLog,
)

AUTO_LATE_TAG = '[AUTO_LATE_FEE]'
AUTO_LOST_TAG = '[AUTO_LOST_ITEM]'
AUTO_ACTOR = 'auto-overdue-system'

_worker_thread: threading.Thread | None = None
_worker_stop_event: threading.Event | None = None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hours_from_minutes(minutes: int) -> int:
    if minutes <= 0:
        return 0
    return (minutes + 59) // 60


def _create_notification(
    db: Session,
    *,
    registration_id: str,
    rental_id: str | None,
    category: RentalNotificationCategory,
    title: str,
    message: str,
    dedupe_key: str | None = None,
    metadata_json: str | None = None,
) -> bool:
    if dedupe_key:
        existing = db.execute(
            select(RentalNotification.id).where(RentalNotification.dedupe_key == dedupe_key)
        ).scalar_one_or_none()
        if existing is not None:
            return False

    notification = RentalNotification(
        registration_id=registration_id,
        rental_id=rental_id,
        category=category,
        title=title,
        message=message,
        dedupe_key=dedupe_key,
        metadata_json=metadata_json,
    )
    db.add(notification)
    return True


def _add_penalty_event(
    db: Session,
    *,
    registration_id: str,
    rental_id: str | None,
    penalty_id: str | None,
    event_type: str,
    amount_ngn: int,
    note: str,
) -> None:
    db.add(
        RentalPenaltyEvent(
            registration_id=registration_id,
            rental_id=rental_id,
            penalty_id=penalty_id,
            event_type=event_type,
            amount_ngn=amount_ngn,
            note=note,
        )
    )


def _find_auto_penalty(db: Session, *, rental_id: str, tag: str) -> RentalPenalty | None:
    return db.execute(
        select(RentalPenalty)
        .where(
            RentalPenalty.rental_id == rental_id,
            RentalPenalty.status == PenaltyStatus.OUTSTANDING,
            RentalPenalty.reason.like(f'{tag}%'),
        )
        .order_by(RentalPenalty.created_at.asc())
    ).scalars().first()


def _has_auto_penalty_record(db: Session, *, rental_id: str, tag: str) -> bool:
    existing = db.execute(
        select(RentalPenalty.id).where(
            RentalPenalty.rental_id == rental_id,
            RentalPenalty.reason.like(f'{tag}%'),
        )
    ).scalar_one_or_none()
    return existing is not None


def _sync_auto_penalty(
    db: Session,
    *,
    rental: PowerBankRental,
    tag: str,
    reason: str,
    target_amount_ngn: int,
    stats: dict[str, int],
) -> RentalPenalty | None:
    target = max(0, int(target_amount_ngn))
    existing = _find_auto_penalty(db, rental_id=rental.id, tag=tag)

    if target <= 0:
        if existing is not None:
            previous = existing.amount_ngn
            existing.status = PenaltyStatus.CLEARED
            existing.amount_ngn = 0
            existing.cleared_at = _now()
            db.add(existing)
            _add_penalty_event(
                db,
                registration_id=rental.registration_id,
                rental_id=rental.id,
                penalty_id=existing.id,
                event_type='cleared',
                amount_ngn=-previous,
                note=f'{tag} penalty cleared automatically.',
            )
            stats['penalties_updated'] += 1
        return None

    if existing is None:
        penalty = RentalPenalty(
            registration_id=rental.registration_id,
            rental_id=rental.id,
            amount_ngn=target,
            reason=f'{tag} {reason}',
            status=PenaltyStatus.OUTSTANDING,
        )
        db.add(penalty)
        db.flush()
        _add_penalty_event(
            db,
            registration_id=rental.registration_id,
            rental_id=rental.id,
            penalty_id=penalty.id,
            event_type='created',
            amount_ngn=target,
            note=f'{tag} penalty created.',
        )
        stats['penalties_updated'] += 1
        return penalty

    if existing.amount_ngn != target:
        delta = target - existing.amount_ngn
        existing.amount_ngn = target
        db.add(existing)
        _add_penalty_event(
            db,
            registration_id=rental.registration_id,
            rental_id=rental.id,
            penalty_id=existing.id,
            event_type='updated',
            amount_ngn=delta,
            note=f'{tag} penalty updated.',
        )
        stats['penalties_updated'] += 1

    return existing


def _deduct_wallet(
    db: Session,
    *,
    registration: StudentRegistration,
    amount_ngn: int,
    reason: str,
) -> int:
    if amount_ngn <= 0 or registration.wallet is None:
        return 0

    wallet = registration.wallet
    if wallet.balance_ngn <= 0:
        return 0

    deducted = min(wallet.balance_ngn, amount_ngn)
    before = wallet.balance_ngn
    wallet.balance_ngn -= deducted
    after = wallet.balance_ngn

    db.add(wallet)
    db.add(
        WalletAdjustmentLog(
            wallet_id=wallet.id,
            registration_id=registration.id,
            delta_ngn=-deducted,
            balance_before_ngn=before,
            balance_after_ngn=after,
            reason=reason,
            adjusted_by=AUTO_ACTOR,
        )
    )

    return deducted


def _apply_auto_restriction(
    db: Session,
    *,
    registration: StudentRegistration,
    reason: str,
    dedupe_key: str,
    stats: dict[str, int],
) -> None:
    changed = False
    if not registration.restricted:
        registration.restricted = True
        changed = True
    if registration.account_active:
        registration.account_active = False
        changed = True
    if registration.verification_status != VerificationStatus.DEACTIVATED:
        if registration.verification_status != VerificationStatus.RESTRICTED:
            registration.verification_status = VerificationStatus.RESTRICTED
            changed = True

    if changed:
        db.add(registration)
        stats['restrictions_applied'] += 1

    created = _create_notification(
        db,
        registration_id=registration.id,
        rental_id=None,
        category=RentalNotificationCategory.ACCOUNT_RESTRICTION,
        title='Account Restricted',
        message=reason,
        dedupe_key=dedupe_key,
    )
    if created:
        stats['notifications_created'] += 1


def _registration_outstanding_penalties(db: Session, registration_id: str) -> int:
    value = db.execute(
        select(func.coalesce(func.sum(RentalPenalty.amount_ngn), 0)).where(
            RentalPenalty.registration_id == registration_id,
            RentalPenalty.status == PenaltyStatus.OUTSTANDING,
        )
    ).scalar_one()
    return int(value or 0)


def process_rental_automation_cycle(db: Session, *, reference_time: datetime | None = None) -> dict[str, int]:
    ref = reference_time or _now()
    stats = {
        'processed_rentals': 0,
        'reminders_sent': 0,
        'overdue_marked': 0,
        'late_fee_charges': 0,
        'penalties_updated': 0,
        'restrictions_applied': 0,
        'lost_escalations': 0,
        'notifications_created': 0,
    }

    rentals = db.execute(
        select(PowerBankRental).where(
            PowerBankRental.status.in_([RentalStatus.ACTIVE, RentalStatus.OVERDUE, RentalStatus.LOST])
        )
    ).scalars().all()

    for rental in rentals:
        stats['processed_rentals'] += 1
        registration = rental.registration
        if registration is None:
            continue

        seconds_to_due = int((rental.due_at - ref).total_seconds())

        if rental.status == RentalStatus.ACTIVE:
            for threshold_minutes in settings.rental_due_reminder_minutes:
                threshold_seconds = threshold_minutes * 60
                if 0 < seconds_to_due <= threshold_seconds:
                    created = _create_notification(
                        db,
                        registration_id=registration.id,
                        rental_id=rental.id,
                        category=RentalNotificationCategory.DUE_REMINDER,
                        title='Rental Due Reminder',
                        message=(
                            f'Your rental {rental.id} is due in about {threshold_minutes} minute(s). '
                            'Return now to avoid late fees.'
                        ),
                        dedupe_key=f'due-reminder:{rental.id}:{threshold_minutes}',
                    )
                    if created:
                        stats['reminders_sent'] += 1
                        stats['notifications_created'] += 1

            if seconds_to_due <= 0:
                rental.status = RentalStatus.OVERDUE
                rental.last_status_at = ref
                db.add(rental)
                stats['overdue_marked'] += 1
                created = _create_notification(
                    db,
                    registration_id=registration.id,
                    rental_id=rental.id,
                    category=RentalNotificationCategory.OVERDUE_ALERT,
                    title='Rental Overdue',
                    message=f'Rental {rental.id} is now overdue. Late fees are now active.',
                    dedupe_key=f'overdue-alert:{rental.id}',
                )
                if created:
                    stats['notifications_created'] += 1

        if rental.status == RentalStatus.OVERDUE:
            overdue_minutes = max(0, int((ref - rental.due_at).total_seconds() // 60))
            late_fee_hours = _hours_from_minutes(overdue_minutes)
            expected_late_fee = late_fee_hours * rental.late_fee_per_hour_ngn
            charge_gap = max(0, expected_late_fee - rental.late_fee_deducted_ngn)

            deducted = 0
            if charge_gap > 0:
                deducted = _deduct_wallet(
                    db,
                    registration=registration,
                    amount_ngn=charge_gap,
                    reason=f'Automatic late-fee deduction for rental {rental.id}',
                )
                if deducted > 0:
                    rental.late_fee_deducted_ngn += deducted
                    rental.total_deducted_ngn += deducted
                    db.add(rental)
                    stats['late_fee_charges'] += deducted
                    _add_penalty_event(
                        db,
                        registration_id=registration.id,
                        rental_id=rental.id,
                        penalty_id=None,
                        event_type='wallet_deduction',
                        amount_ngn=deducted,
                        note='Automatic wallet deduction for overdue late fee.',
                    )
                    created = _create_notification(
                        db,
                        registration_id=registration.id,
                        rental_id=rental.id,
                        category=RentalNotificationCategory.LATE_FEE_DEDUCTION,
                        title='Late Fee Deducted',
                        message=f'₦{deducted} was deducted from wallet for overdue rental {rental.id}.',
                        dedupe_key=f'late-deduction:{rental.id}:{late_fee_hours}',
                    )
                    if created:
                        stats['notifications_created'] += 1

            remaining_late_fee = max(0, expected_late_fee - rental.late_fee_deducted_ngn)
            _sync_auto_penalty(
                db,
                rental=rental,
                tag=AUTO_LATE_TAG,
                reason='Automatic overdue late-fee balance.',
                target_amount_ngn=remaining_late_fee,
                stats=stats,
            )

            if remaining_late_fee > 0:
                created = _create_notification(
                    db,
                    registration_id=registration.id,
                    rental_id=rental.id,
                    category=RentalNotificationCategory.PENALTY_UPDATE,
                    title='Outstanding Rental Penalty',
                    message=(
                        f'Outstanding penalty for rental {rental.id}: ₦{remaining_late_fee}. '
                        'Fund wallet to clear automatically.'
                    ),
                    dedupe_key=f'late-penalty:{rental.id}:{remaining_late_fee}',
                )
                if created:
                    stats['notifications_created'] += 1

            overdue_hours = _hours_from_minutes(overdue_minutes)
            if overdue_hours >= settings.rental_restrict_after_overdue_hours:
                _apply_auto_restriction(
                    db,
                    registration=registration,
                    reason=(
                        f'Account restricted automatically because rental {rental.id} has been overdue '
                        f'for about {overdue_hours} hour(s).'
                    ),
                    dedupe_key=f'auto-restrict-overdue:{registration.id}:{rental.id}',
                    stats=stats,
                )

            if overdue_hours >= settings.rental_lost_escalation_hours:
                rental.status = RentalStatus.LOST
                rental.last_status_at = ref
                db.add(rental)
                rental.power_bank_unit.status = PowerBankUnitStatus.LOST
                db.add(rental.power_bank_unit)

                incident_exists = db.execute(
                    select(RentalIncident.id).where(
                        RentalIncident.rental_id == rental.id,
                        RentalIncident.incident_type == RentalIncidentType.LOST,
                    )
                ).scalar_one_or_none()
                if incident_exists is None:
                    db.add(
                        RentalIncident(
                            rental_id=rental.id,
                            incident_type=RentalIncidentType.LOST,
                            report_note='Automatic lost-item escalation after prolonged overdue period.',
                            reported_by=AUTO_ACTOR,
                        )
                    )

                stats['lost_escalations'] += 1
                created = _create_notification(
                    db,
                    registration_id=registration.id,
                    rental_id=rental.id,
                    category=RentalNotificationCategory.LOST_ESCALATION,
                    title='Rental Escalated As Lost',
                    message=(
                        f'Rental {rental.id} exceeded overdue escalation threshold and has been marked as lost.'
                    ),
                    dedupe_key=f'lost-escalation:{rental.id}',
                )
                if created:
                    stats['notifications_created'] += 1

        if rental.status == RentalStatus.LOST:
            lost_penalty = _find_auto_penalty(db, rental_id=rental.id, tag=AUTO_LOST_TAG)
            if lost_penalty is not None:
                remaining_lost_fee = lost_penalty.amount_ngn
            elif _has_auto_penalty_record(db, rental_id=rental.id, tag=AUTO_LOST_TAG):
                remaining_lost_fee = 0
            else:
                remaining_lost_fee = settings.rental_lost_item_fee_ngn
                _sync_auto_penalty(
                    db,
                    rental=rental,
                    tag=AUTO_LOST_TAG,
                    reason='Lost-item replacement liability.',
                    target_amount_ngn=remaining_lost_fee,
                    stats=stats,
                )
                lost_penalty = _find_auto_penalty(db, rental_id=rental.id, tag=AUTO_LOST_TAG)

            deducted = _deduct_wallet(
                db,
                registration=registration,
                amount_ngn=remaining_lost_fee,
                reason=f'Automatic lost-item deduction for rental {rental.id}',
            )
            if deducted > 0:
                rental.total_deducted_ngn += deducted
                db.add(rental)
                _add_penalty_event(
                    db,
                    registration_id=registration.id,
                    rental_id=rental.id,
                    penalty_id=lost_penalty.id if lost_penalty else None,
                    event_type='wallet_deduction',
                    amount_ngn=deducted,
                    note='Automatic wallet deduction for lost-item escalation.',
                )
                created = _create_notification(
                    db,
                    registration_id=registration.id,
                    rental_id=rental.id,
                    category=RentalNotificationCategory.LATE_FEE_DEDUCTION,
                    title='Lost Item Deduction',
                    message=f'₦{deducted} was deducted from wallet for lost-item liability on rental {rental.id}.',
                    dedupe_key=f'lost-deduction:{rental.id}:{deducted}:{rental.total_deducted_ngn}',
                )
                if created:
                    stats['notifications_created'] += 1

            remaining_after_deduction = max(0, remaining_lost_fee - deducted)
            _sync_auto_penalty(
                db,
                rental=rental,
                tag=AUTO_LOST_TAG,
                reason='Lost-item replacement liability.',
                target_amount_ngn=remaining_after_deduction,
                stats=stats,
            )

            _apply_auto_restriction(
                db,
                registration=registration,
                reason=f'Account restricted because rental {rental.id} is marked as lost.',
                dedupe_key=f'auto-restrict-lost:{registration.id}:{rental.id}',
                stats=stats,
            )

        total_outstanding = _registration_outstanding_penalties(db, registration.id)
        if total_outstanding >= settings.rental_penalty_restrict_threshold_ngn:
            _apply_auto_restriction(
                db,
                registration=registration,
                reason=(
                    f'Account restricted automatically due to outstanding penalties of ₦{total_outstanding}.'
                ),
                dedupe_key=f'auto-restrict-penalty:{registration.id}',
                stats=stats,
            )

    return stats


def run_automation_cycle_once(*, reference_time: datetime | None = None) -> dict[str, int]:
    db = SessionLocal()
    try:
        stats = process_rental_automation_cycle(db, reference_time=reference_time)
        db.commit()
        return stats
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _worker_loop(stop_event: threading.Event) -> None:
    interval = max(15, settings.rental_automation_interval_seconds)
    while not stop_event.is_set():
        try:
            run_automation_cycle_once()
        except Exception as exc:
            print(f'[rental-automation] cycle failed: {exc}')

        stop_event.wait(interval)


def start_rental_automation_worker() -> bool:
    global _worker_thread, _worker_stop_event

    if _worker_thread is not None and _worker_thread.is_alive():
        return False

    stop_event = threading.Event()
    worker = threading.Thread(target=_worker_loop, args=(stop_event,), daemon=True, name='rental-automation')
    worker.start()

    _worker_stop_event = stop_event
    _worker_thread = worker
    return True


def stop_rental_automation_worker(timeout_seconds: float = 5.0) -> None:
    global _worker_thread, _worker_stop_event

    if _worker_stop_event is not None:
        _worker_stop_event.set()

    if _worker_thread is not None and _worker_thread.is_alive():
        _worker_thread.join(timeout=timeout_seconds)

    _worker_thread = None
    _worker_stop_event = None
