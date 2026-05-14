from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from .models import PaymentStatus


class PaystackInitializeRequest(BaseModel):
    registration_id: str = Field(min_length=10, max_length=40)
    email: str = Field(min_length=5, max_length=180)
    amount_ngn: int = Field(default=500, ge=500, le=500)
    callback_url: str | None = Field(default=None, max_length=500)


class PaystackInitializeResponse(BaseModel):
    registration_id: str
    reference: str
    amount_ngn: int
    provider: str
    authorization_url: str
    access_code: str


class PaystackVerifyResponse(BaseModel):
    registration_id: str
    reference: str
    payment_status: PaymentStatus
    verification_status: str
    paid_at: datetime | None


class PaystackWebhookAck(BaseModel):
    status: str
    message: str
