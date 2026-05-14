from __future__ import annotations

import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum as SqlEnum, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class PaymentStatus(str, enum.Enum):
    UNPAID = 'unpaid'
    PENDING = 'pending'
    PAID = 'paid'
    FAILED = 'failed'


class PaymentTransactionStatus(str, enum.Enum):
    INITIATED = 'initiated'
    PAID = 'paid'
    FAILED = 'failed'


class VerificationStatus(str, enum.Enum):
    PROFILE_SUBMITTED = 'profile_submitted'
    SELFIE_UPLOADED = 'selfie_uploaded'
    LIVENESS_VERIFIED = 'liveness_verified'
    PAYMENT_PENDING = 'payment_pending'
    PENDING_ADMIN_APPROVAL = 'pending_admin_approval'
    APPROVED = 'approved'
    REJECTED = 'rejected'
    RESTRICTED = 'restricted'
    DEACTIVATED = 'deactivated'


class RestrictionType(str, enum.Enum):
    RESTRICTION = 'restriction'
    DEACTIVATION = 'deactivation'


class RestrictionRequestStatus(str, enum.Enum):
    PENDING = 'pending'
    APPROVED = 'approved'
    REJECTED = 'rejected'


class CardStatus(str, enum.Enum):
    UNREGISTERED = 'unregistered'
    ACTIVE = 'active'
    BLOCKED = 'blocked'
    DISABLED = 'disabled'
    LOST = 'lost'


class ScanChannel(str, enum.Enum):
    PDF417 = 'pdf417'
    QR = 'qr'
    MANUAL = 'manual'


class PowerBankUnitStatus(str, enum.Enum):
    AVAILABLE = 'available'
    RENTED = 'rented'
    DAMAGED = 'damaged'
    LOST = 'lost'
    MAINTENANCE = 'maintenance'


class RentalStatus(str, enum.Enum):
    ACTIVE = 'active'
    OVERDUE = 'overdue'
    RETURNED = 'returned'
    DAMAGED = 'damaged'
    LOST = 'lost'


class ReturnCondition(str, enum.Enum):
    GOOD = 'good'
    DAMAGED = 'damaged'
    LOST = 'lost'


class PenaltyStatus(str, enum.Enum):
    OUTSTANDING = 'outstanding'
    CLEARED = 'cleared'


class RentalIncidentType(str, enum.Enum):
    DAMAGED = 'damaged'
    LOST = 'lost'
    OTHER = 'other'


class RentalNotificationCategory(str, enum.Enum):
    DUE_REMINDER = 'due_reminder'
    OVERDUE_ALERT = 'overdue_alert'
    LATE_FEE_DEDUCTION = 'late_fee_deduction'
    PENALTY_UPDATE = 'penalty_update'
    ACCOUNT_RESTRICTION = 'account_restriction'
    LOST_ESCALATION = 'lost_escalation'


class StudentRegistration(Base):
    __tablename__ = 'student_registrations'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    phone_number: Mapped[str] = mapped_column(String(30), nullable=False)
    department: Mapped[str] = mapped_column(String(120), nullable=False)
    level: Mapped[str] = mapped_column(String(50), nullable=False)
    matric_number: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    hostel_address: Mapped[str] = mapped_column(Text, nullable=False)
    emergency_contact_name: Mapped[str] = mapped_column(String(140), nullable=False)
    emergency_contact_phone: Mapped[str] = mapped_column(String(30), nullable=False)
    kyc_provider: Mapped[str | None] = mapped_column(String(80), nullable=True)
    kyc_session_id: Mapped[str | None] = mapped_column(String(140), nullable=True)
    kyc_reference: Mapped[str | None] = mapped_column(String(140), nullable=True)
    kyc_status: Mapped[str] = mapped_column(String(40), default='not_started', nullable=False)
    kyc_verification_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    kyc_last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    kyc_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    kyc_payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    registration_fee_ngn: Mapped[int] = mapped_column(Integer, default=500, nullable=False)
    payment_status: Mapped[PaymentStatus] = mapped_column(
        SqlEnum(PaymentStatus, native_enum=False),
        default=PaymentStatus.UNPAID,
        nullable=False,
    )
    payment_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)

    verification_status: Mapped[VerificationStatus] = mapped_column(
        SqlEnum(VerificationStatus, native_enum=False),
        default=VerificationStatus.PROFILE_SUBMITTED,
        nullable=False,
    )

    account_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    restricted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deactivated: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    admin_reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    admin_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    payment_transactions: Mapped[list['PaymentTransaction']] = relationship(
        back_populates='registration',
        cascade='all, delete-orphan',
    )
    restriction_requests: Mapped[list['RestrictionRequest']] = relationship(
        back_populates='registration',
        cascade='all, delete-orphan',
    )
    wallet: Mapped['Wallet | None'] = relationship(back_populates='registration', uselist=False)
    card_pin: Mapped['RegistrationCardPin | None'] = relationship(
        back_populates='registration',
        uselist=False,
        cascade='all, delete-orphan',
    )
    wallet_adjustments: Mapped[list['WalletAdjustmentLog']] = relationship(
        back_populates='registration',
        cascade='all, delete-orphan',
    )
    access_cards: Mapped[list['AccessCard']] = relationship(back_populates='registration')
    power_bank_rentals: Mapped[list['PowerBankRental']] = relationship(back_populates='registration')
    rental_penalties: Mapped[list['RentalPenalty']] = relationship(back_populates='registration')
    rental_notifications: Mapped[list['RentalNotification']] = relationship(
        back_populates='registration',
        cascade='all, delete-orphan',
    )


class RegistrationCardPin(Base):
    __tablename__ = 'registration_card_pins'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        unique=True,
        nullable=False,
    )
    pin_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    registration: Mapped[StudentRegistration] = relationship(back_populates='card_pin')


class PaymentTransaction(Base):
    __tablename__ = 'payment_transactions'
    __table_args__ = (UniqueConstraint('reference', name='uq_payment_transactions_reference'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(String(36), ForeignKey('student_registrations.id', ondelete='CASCADE'))
    provider: Mapped[str] = mapped_column(String(80), default='mockpay', nullable=False)
    reference: Mapped[str] = mapped_column(String(120), nullable=False)
    amount_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[PaymentTransactionStatus] = mapped_column(
        SqlEnum(PaymentTransactionStatus, native_enum=False),
        default=PaymentTransactionStatus.INITIATED,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    registration: Mapped[StudentRegistration] = relationship(back_populates='payment_transactions')


class RestrictionRequest(Base):
    __tablename__ = 'restriction_requests'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(String(36), ForeignKey('student_registrations.id', ondelete='CASCADE'))
    request_type: Mapped[RestrictionType] = mapped_column(
        SqlEnum(RestrictionType, native_enum=False),
        nullable=False,
    )
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[RestrictionRequestStatus] = mapped_column(
        SqlEnum(RestrictionRequestStatus, native_enum=False),
        default=RestrictionRequestStatus.PENDING,
        nullable=False,
    )
    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    registration: Mapped[StudentRegistration] = relationship(back_populates='restriction_requests')


class Wallet(Base):
    __tablename__ = 'wallets'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        unique=True,
    )
    balance_ngn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default='NGN', nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    registration: Mapped[StudentRegistration] = relationship(back_populates='wallet')
    adjustments: Mapped[list['WalletAdjustmentLog']] = relationship(
        back_populates='wallet',
        cascade='all, delete-orphan',
    )


class WalletAdjustmentLog(Base):
    __tablename__ = 'wallet_adjustment_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    wallet_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('wallets.id', ondelete='CASCADE'),
        nullable=False,
    )
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        nullable=False,
    )
    delta_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_before_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_after_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    adjusted_by: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    wallet: Mapped[Wallet] = relationship(back_populates='adjustments')
    registration: Mapped[StudentRegistration] = relationship(back_populates='wallet_adjustments')


class AccessCard(Base):
    __tablename__ = 'access_cards'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    card_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)
    token: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    internal_verification_code_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    pdf417_payload: Mapped[str] = mapped_column(Text, nullable=False)
    qr_payload: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[CardStatus] = mapped_column(
        SqlEnum(CardStatus, native_enum=False),
        default=CardStatus.UNREGISTERED,
        nullable=False,
    )

    registration_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='SET NULL'),
        nullable=True,
    )
    replacement_for_card_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('access_cards.id', ondelete='SET NULL'),
        nullable=True,
    )
    replaced_by_card_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('access_cards.id', ondelete='SET NULL'),
        nullable=True,
    )

    last_scanned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    activated_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    registration: Mapped[StudentRegistration | None] = relationship(back_populates='access_cards')
    replacement_for_card: Mapped['AccessCard | None'] = relationship(
        'AccessCard',
        remote_side='AccessCard.id',
        foreign_keys=[replacement_for_card_id],
        post_update=True,
    )
    replaced_by_card: Mapped['AccessCard | None'] = relationship(
        'AccessCard',
        remote_side='AccessCard.id',
        foreign_keys=[replaced_by_card_id],
        post_update=True,
    )
    scan_logs: Mapped[list['AccessCardScanLog']] = relationship(
        back_populates='card',
        cascade='all, delete-orphan',
    )
    power_bank_rentals: Mapped[list['PowerBankRental']] = relationship(back_populates='card')


class AccessCardScanLog(Base):
    __tablename__ = 'access_card_scan_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    card_pk: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('access_cards.id', ondelete='SET NULL'),
        nullable=True,
    )
    scanned_card_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    scanned_token: Mapped[str | None] = mapped_column(String(120), nullable=True)
    scan_channel: Mapped[ScanChannel] = mapped_column(
        SqlEnum(ScanChannel, native_enum=False),
        default=ScanChannel.PDF417,
        nullable=False,
    )
    scanner_ref: Mapped[str | None] = mapped_column(String(140), nullable=True)
    is_valid: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    card_status_at_scan: Mapped[CardStatus | None] = mapped_column(
        SqlEnum(CardStatus, native_enum=False),
        nullable=True,
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    card: Mapped[AccessCard | None] = relationship(back_populates='scan_logs')


class PowerBankUnit(Base):
    __tablename__ = 'power_bank_units'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    unit_code: Mapped[str] = mapped_column(String(60), unique=True, nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), nullable=False)
    capacity_mah: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[PowerBankUnitStatus] = mapped_column(
        SqlEnum(PowerBankUnitStatus, native_enum=False),
        default=PowerBankUnitStatus.AVAILABLE,
        nullable=False,
    )
    battery_health_percent: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    rentals: Mapped[list['PowerBankRental']] = relationship(back_populates='power_bank_unit')


class PowerBankRental(Base):
    __tablename__ = 'power_bank_rentals'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        nullable=False,
    )
    card_pk: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('access_cards.id', ondelete='RESTRICT'),
        nullable=False,
    )
    power_bank_unit_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('power_bank_units.id', ondelete='RESTRICT'),
        nullable=False,
    )
    status: Mapped[RentalStatus] = mapped_column(
        SqlEnum(RentalStatus, native_enum=False),
        default=RentalStatus.ACTIVE,
        nullable=False,
    )
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_status_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    base_fee_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    late_fee_per_hour_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    late_fee_deducted_ngn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_deducted_ngn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    return_condition: Mapped[ReturnCondition | None] = mapped_column(
        SqlEnum(ReturnCondition, native_enum=False),
        nullable=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    registration: Mapped[StudentRegistration] = relationship(back_populates='power_bank_rentals')
    card: Mapped[AccessCard] = relationship(back_populates='power_bank_rentals')
    power_bank_unit: Mapped[PowerBankUnit] = relationship(back_populates='rentals')
    penalties: Mapped[list['RentalPenalty']] = relationship(
        back_populates='rental',
        cascade='all, delete-orphan',
    )
    incidents: Mapped[list['RentalIncident']] = relationship(
        back_populates='rental',
        cascade='all, delete-orphan',
    )
    notifications: Mapped[list['RentalNotification']] = relationship(
        back_populates='rental',
        cascade='all, delete-orphan',
    )


class RentalPenalty(Base):
    __tablename__ = 'rental_penalties'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        nullable=False,
    )
    rental_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('power_bank_rentals.id', ondelete='SET NULL'),
        nullable=True,
    )
    amount_ngn: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[PenaltyStatus] = mapped_column(
        SqlEnum(PenaltyStatus, native_enum=False),
        default=PenaltyStatus.OUTSTANDING,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    registration: Mapped[StudentRegistration] = relationship(back_populates='rental_penalties')
    rental: Mapped[PowerBankRental | None] = relationship(back_populates='penalties')
    events: Mapped[list['RentalPenaltyEvent']] = relationship(
        back_populates='penalty',
        cascade='all, delete-orphan',
    )


class RentalPenaltyEvent(Base):
    __tablename__ = 'rental_penalty_events'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        nullable=False,
    )
    rental_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('power_bank_rentals.id', ondelete='SET NULL'),
        nullable=True,
    )
    penalty_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('rental_penalties.id', ondelete='SET NULL'),
        nullable=True,
    )
    event_type: Mapped[str] = mapped_column(String(60), nullable=False)
    amount_ngn: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    penalty: Mapped[RentalPenalty | None] = relationship(back_populates='events')


class RentalNotification(Base):
    __tablename__ = 'rental_notifications'
    __table_args__ = (UniqueConstraint('dedupe_key', name='uq_rental_notifications_dedupe_key'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    registration_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('student_registrations.id', ondelete='CASCADE'),
        nullable=False,
    )
    rental_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('power_bank_rentals.id', ondelete='SET NULL'),
        nullable=True,
    )
    category: Mapped[RentalNotificationCategory] = mapped_column(
        SqlEnum(RentalNotificationCategory, native_enum=False),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    dedupe_key: Mapped[str | None] = mapped_column(String(180), nullable=True)
    metadata_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    registration: Mapped[StudentRegistration] = relationship(back_populates='rental_notifications')
    rental: Mapped[PowerBankRental | None] = relationship(back_populates='notifications')


class RentalIncident(Base):
    __tablename__ = 'rental_incidents'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    rental_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey('power_bank_rentals.id', ondelete='CASCADE'),
        nullable=False,
    )
    incident_type: Mapped[RentalIncidentType] = mapped_column(
        SqlEnum(RentalIncidentType, native_enum=False),
        nullable=False,
    )
    report_note: Mapped[str] = mapped_column(Text, nullable=False)
    reported_by: Mapped[str | None] = mapped_column(String(140), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    rental: Mapped[PowerBankRental] = relationship(back_populates='incidents')


class StaffRole(str, enum.Enum):
    SUPER_ADMIN = 'super_admin'
    VERIFICATION_OFFICER = 'verification_officer'
    RENTAL_OFFICER = 'rental_officer'
    FINANCE_OFFICER = 'finance_officer'
    SUPPORT_OFFICER = 'support_officer'
    VIEWER = 'viewer'


class StaffAccount(Base):
    __tablename__ = 'platform_staff_accounts'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(180), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[StaffRole] = mapped_column(
        SqlEnum(StaffRole, native_enum=False),
        default=StaffRole.VIEWER,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('platform_staff_accounts.id', ondelete='SET NULL'),
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class AdminAuditLog(Base):
    __tablename__ = 'platform_admin_audit_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    actor_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey('platform_staff_accounts.id', ondelete='SET NULL'),
    )
    actor_email: Mapped[str] = mapped_column(String(180), nullable=False)
    actor_role: Mapped[StaffRole | None] = mapped_column(SqlEnum(StaffRole, native_enum=False), nullable=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(120), nullable=False)
    resource_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    metadata_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
