from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import create_audit_log
from ..auth_schemas import (
    AuditLogRead,
    AuthTokenResponse,
    RoleUpdateRequest,
    StaffCreateRequest,
    StaffLoginRequest,
    StaffRead,
    StaffStatusUpdateRequest,
    TokenRefreshRequest,
)
from ..config import settings
from ..db import get_db
from ..deps import AuthPrincipal, get_current_principal, require_roles
from ..models import AdminAuditLog, StaffAccount, StaffRole
from ..security import AuthError, create_access_token, create_refresh_token, decode_token, hash_password, verify_password

router = APIRouter(prefix='/auth', tags=['auth'])


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _to_staff_read(account: StaffAccount) -> StaffRead:
    return StaffRead.model_validate(account)


def _token_response(account: StaffAccount) -> AuthTokenResponse:
    return AuthTokenResponse(
        access_token=create_access_token(account),
        refresh_token=create_refresh_token(account),
        expires_in_seconds=settings.jwt_access_token_ttl_minutes * 60,
        staff=_to_staff_read(account),
    )


def bootstrap_default_super_admin(db: Session) -> None:
    email = settings.auth_default_super_admin_email
    password = settings.auth_default_super_admin_password
    if not email or not password:
        return

    normalized = _normalize_email(email)
    existing = db.execute(select(StaffAccount).where(StaffAccount.email == normalized)).scalar_one_or_none()
    if existing is not None:
        return

    account = StaffAccount(
        email=normalized,
        password_hash=hash_password(password),
        role=StaffRole.SUPER_ADMIN,
        is_active=True,
    )
    db.add(account)
    db.commit()


@router.post('/login', response_model=AuthTokenResponse)
def login(payload: StaffLoginRequest, db: Session = Depends(get_db)):
    normalized = _normalize_email(payload.email)
    account = db.execute(select(StaffAccount).where(StaffAccount.email == normalized)).scalar_one_or_none()
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Invalid credentials.')

    if not account.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail='Staff account is disabled.')

    account.last_login_at = _now()
    db.add(account)
    db.commit()
    db.refresh(account)

    return _token_response(account)


@router.post('/refresh', response_model=AuthTokenResponse)
def refresh_token(payload: TokenRefreshRequest, db: Session = Depends(get_db)):
    try:
        token_payload = decode_token(payload.refresh_token)
    except AuthError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc

    if token_payload.get('token_type') != 'refresh':
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Refresh token required.')

    account = db.get(StaffAccount, token_payload['sub'])
    if account is None or not account.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Staff account not found or inactive.')

    return _token_response(account)


@router.get('/me', response_model=StaffRead)
def get_me(
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    if principal.is_legacy:
        return StaffRead(
            id=principal.id,
            email=principal.email,
            role=principal.role,
            is_active=True,
            last_login_at=None,
            created_at=_now(),
        )

    account = db.get(StaffAccount, principal.id)
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Staff account not found.')

    return _to_staff_read(account)


@router.post(
    '/staff',
    response_model=StaffRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles(StaffRole.SUPER_ADMIN))],
)
def create_staff_account(
    payload: StaffCreateRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    normalized = _normalize_email(payload.email)
    existing = db.execute(select(StaffAccount).where(StaffAccount.email == normalized)).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Staff account already exists.')

    account = StaffAccount(
        email=normalized,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=payload.is_active,
        created_by=None if principal.is_legacy else principal.id,
    )
    db.add(account)
    create_audit_log(
        db,
        actor=principal,
        action='staff_account.create',
        resource_type='staff_account',
        resource_id=normalized,
        metadata={'role': payload.role.value, 'is_active': payload.is_active},
    )
    db.commit()
    db.refresh(account)

    return _to_staff_read(account)


@router.get(
    '/staff',
    response_model=list[StaffRead],
    dependencies=[Depends(require_roles(StaffRole.SUPER_ADMIN))],
)
def list_staff_accounts(
    role: StaffRole | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = select(StaffAccount).order_by(StaffAccount.created_at.desc())
    if role is not None:
        query = query.where(StaffAccount.role == role)
    accounts = db.execute(query).scalars().all()
    return [_to_staff_read(item) for item in accounts]


@router.post(
    '/staff/{staff_id}/status',
    response_model=StaffRead,
    dependencies=[Depends(require_roles(StaffRole.SUPER_ADMIN))],
)
def update_staff_status(
    staff_id: str,
    payload: StaffStatusUpdateRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    account = db.get(StaffAccount, staff_id)
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Staff account not found.')

    account.is_active = payload.is_active
    db.add(account)
    create_audit_log(
        db,
        actor=principal,
        action='staff_account.status_update',
        resource_type='staff_account',
        resource_id=staff_id,
        metadata={'is_active': payload.is_active},
    )
    db.commit()
    db.refresh(account)

    return _to_staff_read(account)


@router.post(
    '/staff/{staff_id}/role',
    response_model=StaffRead,
    dependencies=[Depends(require_roles(StaffRole.SUPER_ADMIN))],
)
def update_staff_role(
    staff_id: str,
    payload: RoleUpdateRequest,
    principal: AuthPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    account = db.get(StaffAccount, staff_id)
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Staff account not found.')

    account.role = payload.role
    db.add(account)
    create_audit_log(
        db,
        actor=principal,
        action='staff_account.role_update',
        resource_type='staff_account',
        resource_id=staff_id,
        metadata={'role': payload.role.value},
    )
    db.commit()
    db.refresh(account)

    return _to_staff_read(account)


@router.get(
    '/audit-logs',
    response_model=list[AuditLogRead],
    dependencies=[Depends(require_roles(StaffRole.SUPER_ADMIN))],
)
def list_audit_logs(
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    logs = db.execute(
        select(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(limit)
    ).scalars().all()
    return [AuditLogRead.model_validate(item) for item in logs]
