from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from .models import StaffRole


class StaffLoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=8, max_length=128)


class TokenRefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=20)


class StaffRead(BaseModel):
    id: str
    email: str
    role: StaffRole
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime

    model_config = {'from_attributes': True}


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = 'bearer'
    expires_in_seconds: int
    staff: StaffRead


class StaffCreateRequest(BaseModel):
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=8, max_length=128)
    role: StaffRole
    is_active: bool = True


class StaffStatusUpdateRequest(BaseModel):
    is_active: bool


class RoleUpdateRequest(BaseModel):
    role: StaffRole


class AuditLogRead(BaseModel):
    id: str
    actor_id: str | None
    actor_email: str
    actor_role: StaffRole | None
    action: str
    resource_type: str
    resource_id: str | None
    metadata_json: str | None
    created_at: datetime

    model_config = {'from_attributes': True}
