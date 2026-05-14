from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    app_name: str
    api_prefix: str
    environment: str
    database_url: str
    database_pool_size: int
    database_max_overflow: int
    database_pool_timeout_seconds: int
    database_pool_recycle_seconds: int
    admin_api_token: str
    legacy_admin_token_enabled: bool
    cors_origins: list[str]
    registration_capture_dir: Path
    rental_automation_enabled: bool
    rental_automation_interval_seconds: int
    rental_due_reminder_minutes: list[int]
    rental_restrict_after_overdue_hours: int
    rental_lost_escalation_hours: int
    rental_lost_item_fee_ngn: int
    rental_penalty_restrict_threshold_ngn: int
    redis_url: str
    celery_broker_url: str
    celery_result_backend: str
    celery_rental_automation_schedule_seconds: int
    jwt_secret_key: str
    jwt_algorithm: str
    jwt_access_token_ttl_minutes: int
    jwt_refresh_token_ttl_minutes: int
    auth_default_super_admin_email: str | None
    auth_default_super_admin_password: str | None
    supabase_url: str | None
    supabase_anon_key: str | None
    supabase_service_role_key: str | None
    supabase_jwt_secret: str | None
    paystack_secret_key: str | None
    paystack_public_key: str | None
    paystack_webhook_secret: str | None
    paystack_callback_url: str | None
    whatsapp_cloud_api_version: str
    whatsapp_access_token: str | None
    whatsapp_phone_number_id: str | None
    whatsapp_review_recipient_phone: str | None
    event_bus_channel: str
    service_base_url: str | None
    frontend_base_url: str | None


def _split_origins(value: str) -> list[str]:
    parts = [item.strip() for item in value.split(',') if item.strip()]
    return parts or ['*']


def _to_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {'1', 'true', 'yes', 'on'}


def _to_int(value: str | None, default: int, minimum: int) -> int:
    if value is None:
        return default
    try:
        parsed = int(value)
    except ValueError:
        return default
    return max(minimum, parsed)


def _to_int_list(value: str | None, default: list[int], minimum: int) -> list[int]:
    if value is None:
        return default
    numbers: list[int] = []
    for part in value.split(','):
        item = part.strip()
        if not item:
            continue
        try:
            parsed = int(item)
        except ValueError:
            continue
        numbers.append(max(minimum, parsed))
    unique_sorted = sorted(set(numbers), reverse=True)
    return unique_sorted or default


def _to_opt_str(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _resolve_database_url() -> str:
    explicit = _to_opt_str(os.getenv('FASTAPI_DATABASE_URL'))
    if explicit:
        return explicit

    # Supabase-hosted Postgres URI fallback. Use your pooled/project connection string.
    supabase_db_url = _to_opt_str(os.getenv('SUPABASE_DB_URL')) or _to_opt_str(os.getenv('SUPABASE_DATABASE_URL'))
    if supabase_db_url:
        return supabase_db_url

    if Path('backend').exists():
        return 'sqlite:///./backend/student_registration.db'
    return 'sqlite:///./student_registration.db'


def get_settings() -> Settings:
    redis_url = os.getenv('FASTAPI_REDIS_URL', 'redis://localhost:6379/0')
    default_capture_dir = 'backend/private_captures' if Path('backend').exists() else 'private_captures'

    return Settings(
        app_name=os.getenv('FASTAPI_APP_NAME', 'Darcbugs Platform API'),
        api_prefix='/api/v1',
        environment=os.getenv('FASTAPI_ENV', 'development').strip().lower(),
        database_url=_resolve_database_url(),
        database_pool_size=_to_int(os.getenv('FASTAPI_DB_POOL_SIZE'), default=20, minimum=1),
        database_max_overflow=_to_int(os.getenv('FASTAPI_DB_MAX_OVERFLOW'), default=30, minimum=0),
        database_pool_timeout_seconds=_to_int(os.getenv('FASTAPI_DB_POOL_TIMEOUT_SECONDS'), default=30, minimum=1),
        database_pool_recycle_seconds=_to_int(os.getenv('FASTAPI_DB_POOL_RECYCLE_SECONDS'), default=1800, minimum=30),
        admin_api_token=os.getenv('FASTAPI_ADMIN_API_TOKEN', 'dev-admin-token'),
        legacy_admin_token_enabled=_to_bool(os.getenv('FASTAPI_LEGACY_ADMIN_TOKEN_ENABLED'), default=True),
        cors_origins=_split_origins(
            os.getenv(
                'FASTAPI_CORS_ORIGINS',
                'http://localhost:3000,http://127.0.0.1:3000',
            )
        ),
        registration_capture_dir=Path(
            os.getenv('FASTAPI_REGISTRATION_CAPTURE_DIR', default_capture_dir)
        ).resolve(),
        rental_automation_enabled=_to_bool(os.getenv('FASTAPI_RENTAL_AUTOMATION_ENABLED'), default=True),
        rental_automation_interval_seconds=_to_int(
            os.getenv('FASTAPI_RENTAL_AUTOMATION_INTERVAL_SECONDS'),
            default=60,
            minimum=15,
        ),
        rental_due_reminder_minutes=_to_int_list(
            os.getenv('FASTAPI_RENTAL_DUE_REMINDER_MINUTES'),
            default=[120, 60, 15],
            minimum=1,
        ),
        rental_restrict_after_overdue_hours=_to_int(
            os.getenv('FASTAPI_RENTAL_RESTRICT_AFTER_OVERDUE_HOURS'),
            default=24,
            minimum=1,
        ),
        rental_lost_escalation_hours=_to_int(
            os.getenv('FASTAPI_RENTAL_LOST_ESCALATION_HOURS'),
            default=72,
            minimum=1,
        ),
        rental_lost_item_fee_ngn=_to_int(
            os.getenv('FASTAPI_RENTAL_LOST_ITEM_FEE_NGN'),
            default=15000,
            minimum=0,
        ),
        rental_penalty_restrict_threshold_ngn=_to_int(
            os.getenv('FASTAPI_RENTAL_RESTRICT_PENALTY_THRESHOLD_NGN'),
            default=5000,
            minimum=0,
        ),
        redis_url=redis_url,
        celery_broker_url=os.getenv('FASTAPI_CELERY_BROKER_URL', redis_url),
        celery_result_backend=os.getenv('FASTAPI_CELERY_RESULT_BACKEND', redis_url),
        celery_rental_automation_schedule_seconds=_to_int(
            os.getenv('FASTAPI_CELERY_RENTAL_AUTOMATION_SCHEDULE_SECONDS'),
            default=60,
            minimum=15,
        ),
        jwt_secret_key=os.getenv('FASTAPI_JWT_SECRET_KEY', 'change-this-jwt-secret'),
        jwt_algorithm=os.getenv('FASTAPI_JWT_ALGORITHM', 'HS256'),
        jwt_access_token_ttl_minutes=_to_int(
            os.getenv('FASTAPI_JWT_ACCESS_TOKEN_TTL_MINUTES'),
            default=30,
            minimum=5,
        ),
        jwt_refresh_token_ttl_minutes=_to_int(
            os.getenv('FASTAPI_JWT_REFRESH_TOKEN_TTL_MINUTES'),
            default=10080,
            minimum=60,
        ),
        auth_default_super_admin_email=_to_opt_str(os.getenv('FASTAPI_DEFAULT_SUPER_ADMIN_EMAIL')),
        auth_default_super_admin_password=_to_opt_str(os.getenv('FASTAPI_DEFAULT_SUPER_ADMIN_PASSWORD')),
        supabase_url=_to_opt_str(os.getenv('SUPABASE_URL')),
        supabase_anon_key=_to_opt_str(os.getenv('SUPABASE_ANON_KEY')),
        supabase_service_role_key=_to_opt_str(os.getenv('SUPABASE_SERVICE_ROLE_KEY')),
        supabase_jwt_secret=_to_opt_str(os.getenv('SUPABASE_JWT_SECRET')),
        paystack_secret_key=_to_opt_str(os.getenv('PAYSTACK_SECRET_KEY')),
        paystack_public_key=_to_opt_str(os.getenv('PAYSTACK_PUBLIC_KEY')),
        paystack_webhook_secret=_to_opt_str(os.getenv('PAYSTACK_WEBHOOK_SECRET')),
        paystack_callback_url=_to_opt_str(os.getenv('PAYSTACK_CALLBACK_URL')),
        whatsapp_cloud_api_version=os.getenv('WHATSAPP_CLOUD_API_VERSION', 'v23.0').strip() or 'v23.0',
        whatsapp_access_token=_to_opt_str(os.getenv('WHATSAPP_ACCESS_TOKEN')),
        whatsapp_phone_number_id=_to_opt_str(os.getenv('WHATSAPP_PHONE_NUMBER_ID')),
        whatsapp_review_recipient_phone=_to_opt_str(os.getenv('WHATSAPP_REVIEW_RECIPIENT_PHONE')),
        event_bus_channel=os.getenv('FASTAPI_EVENT_BUS_CHANNEL', 'darcbugs.events.v1'),
        service_base_url=_to_opt_str(os.getenv('FASTAPI_SERVICE_BASE_URL')),
        frontend_base_url=_to_opt_str(os.getenv('FRONTEND_BASE_URL')),
    )


settings = get_settings()
