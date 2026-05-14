from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from .models import (
    CardStatus,
    PenaltyStatus,
    PaymentStatus,
    PaymentTransactionStatus,
    PowerBankUnitStatus,
    RentalNotificationCategory,
    RentalIncidentType,
    RentalStatus,
    ReturnCondition,
    ScanChannel,
    RestrictionRequestStatus,
    RestrictionType,
    VerificationStatus,
)


class StudentRegistrationCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=140)
    phone_number: str = Field(min_length=7, max_length=30)
    department: str = Field(min_length=2, max_length=120)
    level: str = Field(min_length=1, max_length=50)
    matric_number: str = Field(min_length=3, max_length=80)
    hostel_address: str = Field(min_length=5, max_length=400)
    emergency_contact_name: str = Field(min_length=2, max_length=140)
    emergency_contact_phone: str = Field(min_length=7, max_length=30)
    registration_fee_ngn: int = Field(default=500, ge=500, le=500)
    access_card_pin: str = Field(min_length=4, max_length=4, pattern=r'^\d{4}$')


class KycStatusRead(BaseModel):
    provider: str | None
    session_id: str | None
    reference: str | None
    status: str
    verification_url: str | None
    last_error: str | None
    verified_at: datetime | None
    payload: dict | None = None


class WalletRead(BaseModel):
    id: str
    registration_id: str
    balance_ngn: int
    currency: str
    created_at: datetime
    updated_at: datetime

    model_config = {'from_attributes': True}


class WalletAdjustmentRequest(BaseModel):
    delta_ngn: int = Field(ge=-500000, le=500000)
    reason: str = Field(min_length=3, max_length=600)
    reviewed_by: str = Field(min_length=2, max_length=120)


class WalletAdjustmentLogRead(BaseModel):
    id: str
    wallet_id: str
    registration_id: str
    delta_ngn: int
    balance_before_ngn: int
    balance_after_ngn: int
    reason: str
    adjusted_by: str
    created_at: datetime

    model_config = {'from_attributes': True}


class StudentRegistrationRead(BaseModel):
    id: str
    registration_id: str
    full_name: str
    phone_number: str
    department: str
    level: str
    matric_number: str
    hostel_address: str
    emergency_contact_name: str
    emergency_contact_phone: str
    kyc: KycStatusRead
    registration_fee_ngn: int
    payment_status: PaymentStatus
    payment_reference: str | None
    verification_status: VerificationStatus
    account_active: bool
    restricted: bool
    deactivated: bool
    admin_reviewed_by: str | None
    admin_note: str | None
    admin_reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime
    wallet: WalletRead | None
    has_access_card_pin: bool


class LiveCameraVerificationRequest(BaseModel):
    image_data_url: str = Field(min_length=64, max_length=8_000_000)
    client_blur_score: float | None = Field(default=None, ge=0, le=10_000_000)
    client_face_count: int | None = Field(default=None, ge=0, le=8)


class PaymentInitiateRequest(BaseModel):
    provider: str = Field(default='mockpay', max_length=80)
    amount_ngn: int | None = Field(default=None, ge=1, le=500000)


class PaymentInitiateResponse(BaseModel):
    registration_id: str
    reference: str
    provider: str
    amount_ngn: int
    status: PaymentTransactionStatus


class PaymentConfirmRequest(BaseModel):
    reference: str = Field(min_length=6, max_length=120)
    status: Literal['paid', 'failed']


class PaymentConfirmResponse(BaseModel):
    registration_id: str
    reference: str
    payment_status: PaymentStatus
    verification_status: VerificationStatus


class RestrictionRequestCreate(BaseModel):
    request_type: RestrictionType
    reason: str = Field(min_length=8, max_length=600)


class RestrictionRequestRead(BaseModel):
    id: str
    registration_id: str
    request_type: RestrictionType
    reason: str
    status: RestrictionRequestStatus
    reviewed_by: str | None
    reviewed_note: str | None
    reviewed_at: datetime | None
    created_at: datetime

    model_config = {'from_attributes': True}


class AdminReviewAction(BaseModel):
    reviewed_by: str = Field(min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=600)


class AdminStateAction(BaseModel):
    state: Literal['active', 'restricted', 'deactivated']
    reviewed_by: str = Field(min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=600)


class RestrictionResolveAction(BaseModel):
    decision: Literal['approved', 'rejected']
    reviewed_by: str = Field(min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=600)


class AccessCardCreateRequest(BaseModel):
    include_qr_code: bool = True
    note: str | None = Field(default=None, max_length=600)


class AccessCardActivateRequest(BaseModel):
    reviewed_by: str = Field(min_length=2, max_length=120)
    registration_id: str | None = Field(default=None, min_length=10, max_length=40)
    note: str | None = Field(default=None, max_length=600)


class AccessCardStatusUpdateRequest(BaseModel):
    status: CardStatus
    reviewed_by: str = Field(min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=600)


class AccessCardReplaceRequest(BaseModel):
    reviewed_by: str = Field(min_length=2, max_length=120)
    include_qr_code: bool = True
    reason: str = Field(min_length=5, max_length=600)


class AccessCardRead(BaseModel):
    id: str
    card_id: str
    token: str
    has_qr_code: bool
    status: CardStatus
    registration_id: str | None
    replacement_for_card_id: str | None
    replaced_by_card_id: str | None
    last_scanned_at: datetime | None
    activated_by: str | None
    activated_at: datetime | None
    admin_note: str | None
    created_at: datetime
    updated_at: datetime


class AccessCardCreateResponse(BaseModel):
    card: AccessCardRead
    pdf417_payload: str
    qr_payload: str | None
    internal_verification_code: str
    pdf417_image_data_url: str | None
    qr_image_data_url: str | None


class AccessCardScanValidateRequest(BaseModel):
    payload: str = Field(min_length=8, max_length=600)
    scan_channel: ScanChannel = ScanChannel.PDF417
    scanner_ref: str | None = Field(default=None, max_length=140)


class AccessCardScanValidationResponse(BaseModel):
    is_valid: bool
    message: str
    card_id: str | None
    status: CardStatus | None
    last_scanned_at: datetime | None


class AccessCardScanLogRead(BaseModel):
    id: str
    card_pk: str | None
    scanned_card_id: str | None
    scanned_token: str | None
    scan_channel: ScanChannel
    scanner_ref: str | None
    is_valid: bool
    card_status_at_scan: CardStatus | None
    message: str
    created_at: datetime

    model_config = {'from_attributes': True}


class PowerBankUnitCreateRequest(BaseModel):
    unit_code: str = Field(min_length=3, max_length=60)
    model_name: str = Field(min_length=2, max_length=120)
    capacity_mah: int = Field(ge=1000, le=100000)
    battery_health_percent: int = Field(default=100, ge=0, le=100)
    status: PowerBankUnitStatus = PowerBankUnitStatus.AVAILABLE
    notes: str | None = Field(default=None, max_length=600)


class PowerBankUnitStatusUpdateRequest(BaseModel):
    status: PowerBankUnitStatus
    notes: str | None = Field(default=None, max_length=600)


class PowerBankUnitRead(BaseModel):
    id: str
    unit_code: str
    model_name: str
    capacity_mah: int
    status: PowerBankUnitStatus
    battery_health_percent: int
    notes: str | None
    created_at: datetime
    updated_at: datetime


class RentalPenaltyRead(BaseModel):
    id: str
    registration_id: str
    rental_id: str | None
    amount_ngn: int
    reason: str
    status: PenaltyStatus
    created_at: datetime
    cleared_at: datetime | None

    model_config = {'from_attributes': True}


class RentalPenaltyEventRead(BaseModel):
    id: str
    registration_id: str
    rental_id: str | None
    penalty_id: str | None
    event_type: str
    amount_ngn: int
    note: str
    created_at: datetime

    model_config = {'from_attributes': True}


class RentalNotificationRead(BaseModel):
    id: str
    registration_id: str
    rental_id: str | None
    category: RentalNotificationCategory
    title: str
    message: str
    dedupe_key: str | None
    metadata_json: str | None
    is_read: bool
    created_at: datetime
    read_at: datetime | None

    model_config = {'from_attributes': True}


class PowerBankRentalRead(BaseModel):
    id: str
    registration_id: str
    card_pk: str
    power_bank_unit_id: str
    power_bank_unit_code: str
    status: RentalStatus
    started_at: datetime
    due_at: datetime
    returned_at: datetime | None
    last_status_at: datetime
    base_fee_ngn: int
    late_fee_per_hour_ngn: int
    late_fee_deducted_ngn: int
    total_deducted_ngn: int
    return_condition: ReturnCondition | None
    notes: str | None
    is_overdue: bool
    overdue_minutes: int
    countdown_seconds: int
    created_at: datetime
    updated_at: datetime


class RentalEligibilityCheckRequest(BaseModel):
    scan_payload: str = Field(min_length=8, max_length=600)
    scanner_ref: str | None = Field(default=None, max_length=140)
    scan_channel: ScanChannel = ScanChannel.PDF417


class RentalEligibilityCheckResponse(BaseModel):
    allowed: bool
    message: str
    registration_id: str | None
    card_id: str | None
    verification_status: VerificationStatus | None
    wallet_balance_ngn: int | None
    active_rentals: int
    outstanding_penalties_ngn: int
    blocked_account: bool
    requires_card_pin: bool


class StartRentalRequest(BaseModel):
    scan_payload: str = Field(min_length=8, max_length=600)
    access_card_pin: str = Field(min_length=4, max_length=4, pattern=r'^\d{4}$')
    power_bank_unit_code: str = Field(min_length=3, max_length=60)
    rental_hours: int = Field(default=6, ge=1, le=168)
    base_fee_ngn: int = Field(default=500, ge=0, le=100000)
    late_fee_per_hour_ngn: int = Field(default=150, ge=0, le=100000)
    scanner_ref: str | None = Field(default=None, max_length=140)
    scan_channel: ScanChannel = ScanChannel.PDF417
    note: str | None = Field(default=None, max_length=600)


class ReturnRentalRequest(BaseModel):
    condition: ReturnCondition = ReturnCondition.GOOD
    note: str | None = Field(default=None, max_length=600)
    additional_fee_ngn: int = Field(default=0, ge=0, le=300000)
    confirmed_by: str | None = Field(default=None, max_length=140)


class ReportRentalIncidentRequest(BaseModel):
    incident_type: RentalIncidentType
    report_note: str = Field(min_length=3, max_length=600)
    reported_by: str | None = Field(default=None, max_length=140)


class RentalIncidentRead(BaseModel):
    id: str
    rental_id: str
    incident_type: RentalIncidentType
    report_note: str
    reported_by: str | None
    created_at: datetime

    model_config = {'from_attributes': True}


class RentalDashboardRead(BaseModel):
    active_rentals: int
    overdue_rentals: int
    returned_today: int
    damaged_or_lost_today: int
    outstanding_penalties_ngn: int
    late_fees_collected_ngn: int
    inventory_total: int
    inventory_available: int
    inventory_rented: int
    inventory_damaged: int
    inventory_lost: int
    recent_rentals: list[PowerBankRentalRead]


class RentalAutomationRunResponse(BaseModel):
    processed_rentals: int
    reminders_sent: int
    overdue_marked: int
    late_fee_charges: int
    penalties_updated: int
    restrictions_applied: int
    lost_escalations: int
    notifications_created: int
    timestamp: datetime
