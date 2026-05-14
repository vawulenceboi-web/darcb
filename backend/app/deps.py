from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import StaffAccount, StaffRole
from .security import AuthError, decode_token, ensure_role

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthPrincipal:
    id: str
    email: str
    role: StaffRole
    is_legacy: bool = False


ADMIN_ROLES: set[StaffRole] = {
    StaffRole.SUPER_ADMIN,
    StaffRole.VERIFICATION_OFFICER,
    StaffRole.RENTAL_OFFICER,
    StaffRole.FINANCE_OFFICER,
    StaffRole.LOGISTICS_OFFICER,
    StaffRole.SUPPORT_OFFICER,
}


def _unauthorized(message: str = 'Authentication required.') -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=message)


def _forbidden(message: str = 'Insufficient permissions.') -> HTTPException:
    return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=message)


def _legacy_admin_principal(x_admin_token: str | None) -> AuthPrincipal | None:
    if not settings.legacy_admin_token_enabled:
        return None
    if not x_admin_token:
        return None
    if x_admin_token != settings.admin_api_token:
        return None
    return AuthPrincipal(
        id='legacy-admin-token',
        email='legacy-admin@local',
        role=StaffRole.SUPER_ADMIN,
        is_legacy=True,
    )


def _principal_from_bearer(
    credentials: HTTPAuthorizationCredentials,
    db: Session,
) -> AuthPrincipal:
    token = credentials.credentials.strip()
    if not token:
        raise _unauthorized('Bearer token is empty.')

    try:
        payload = decode_token(token)
    except AuthError as exc:
        raise _unauthorized(str(exc)) from exc

    if payload.get('token_type') != 'access':
        raise _unauthorized('Access token required.')

    staff_id = payload['sub']
    claimed_role = ensure_role(payload['role'])

    account = db.get(StaffAccount, staff_id)
    if account is None or not account.is_active:
        raise _unauthorized('Staff account is inactive or missing.')

    if account.role != claimed_role:
        raise _unauthorized('Token role is out-of-date. Please log in again.')

    return AuthPrincipal(id=account.id, email=account.email, role=account.role, is_legacy=False)


def get_current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_admin_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> AuthPrincipal:
    if credentials is not None:
        return _principal_from_bearer(credentials, db)

    legacy = _legacy_admin_principal(x_admin_token)
    if legacy is not None:
        return legacy

    raise _unauthorized()


def require_roles(*roles: StaffRole):
    allowed = set(roles)

    def _dependency(principal: AuthPrincipal = Depends(get_current_principal)) -> AuthPrincipal:
        if principal.role not in allowed:
            raise _forbidden()
        return principal

    return _dependency


def require_any_role(
    allowed_roles: Iterable[StaffRole],
    principal: AuthPrincipal = Depends(get_current_principal),
) -> AuthPrincipal:
    if principal.role not in set(allowed_roles):
        raise _forbidden()
    return principal


def require_admin_token(principal: AuthPrincipal = Depends(get_current_principal)) -> AuthPrincipal:
    if principal.role not in ADMIN_ROLES:
        raise _forbidden('Admin access required.')
    return principal
