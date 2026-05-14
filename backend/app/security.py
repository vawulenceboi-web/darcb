from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from jose import JWTError, jwt
from passlib.context import CryptContext

from .config import settings
from .models import StaffAccount, StaffRole

pwd_context = CryptContext(schemes=['bcrypt'], deprecated='auto')


class AuthError(ValueError):
    pass


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    return pwd_context.verify(plain_password, password_hash)


def _build_token_payload(
    *,
    staff: StaffAccount,
    token_type: str,
    expires_delta: timedelta,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    exp = now + expires_delta
    return {
        'sub': staff.id,
        'email': staff.email,
        'role': staff.role.value,
        'token_type': token_type,
        'iat': int(now.timestamp()),
        'exp': int(exp.timestamp()),
    }


def create_access_token(staff: StaffAccount) -> str:
    payload = _build_token_payload(
        staff=staff,
        token_type='access',
        expires_delta=timedelta(minutes=settings.jwt_access_token_ttl_minutes),
    )
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_refresh_token(staff: StaffAccount) -> str:
    payload = _build_token_payload(
        staff=staff,
        token_type='refresh',
        expires_delta=timedelta(minutes=settings.jwt_refresh_token_ttl_minutes),
    )
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except JWTError as exc:
        raise AuthError('Invalid or expired token.') from exc

    subject = payload.get('sub')
    token_type = payload.get('token_type')
    role = payload.get('role')
    if not subject or not token_type or not role:
        raise AuthError('Malformed token payload.')

    return payload


def ensure_role(value: str) -> StaffRole:
    try:
        return StaffRole(value)
    except ValueError as exc:
        raise AuthError('Invalid role claim.') from exc
