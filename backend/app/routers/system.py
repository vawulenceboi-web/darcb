from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import SessionLocal, get_db
from ..deps import ADMIN_ROLES, AuthPrincipal, require_admin_token
from ..events import hub, make_event, publish_event
from ..models import PowerBankRental, RentalStatus, StaffAccount
from ..security import AuthError, decode_token, ensure_role

router = APIRouter(prefix='/system', tags=['system'])


class EventEmitRequest(BaseModel):
    event_type: str = Field(min_length=3, max_length=120)
    payload: dict = Field(default_factory=dict)


@router.get('/healthz')
def healthz() -> dict[str, str]:
    return {'status': 'ok'}


@router.get('/runtime')
def runtime_status(
    principal: AuthPrincipal = Depends(require_admin_token),
    db: Session = Depends(get_db),
):
    active_staff = db.execute(
        select(func.count()).select_from(StaffAccount).where(StaffAccount.is_active.is_(True))
    ).scalar_one()
    active_rentals = db.execute(
        select(func.count())
        .select_from(PowerBankRental)
        .where(PowerBankRental.status.in_([RentalStatus.ACTIVE, RentalStatus.OVERDUE]))
    ).scalar_one()

    return {
        'app_name': settings.app_name,
        'environment': settings.environment,
        'api_prefix': settings.api_prefix,
        'frontend_base_url': settings.frontend_base_url,
        'database_url_is_supabase': 'supabase.co' in settings.database_url,
        'redis_url': settings.redis_url,
        'event_bus_channel': settings.event_bus_channel,
        'active_staff_accounts': int(active_staff),
        'active_rentals': int(active_rentals),
        'requested_by': principal.email,
        'timestamp': datetime.now(timezone.utc).isoformat(),
    }


@router.post('/events/emit')
def emit_event(
    payload: EventEmitRequest,
    principal: AuthPrincipal = Depends(require_admin_token),
):
    delivered = publish_event(
        payload.event_type,
        {
            'requested_by': principal.email,
            'payload': payload.payload,
        },
    )

    if not delivered:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail='Redis event bus unavailable.')

    return {
        'status': 'published',
        'event_type': payload.event_type,
    }


async def _authorize_ws(websocket: WebSocket) -> tuple[str, str]:
    token = websocket.query_params.get('token')
    legacy_token = websocket.query_params.get('admin_token')

    if token:
        try:
            payload = decode_token(token)
        except AuthError:
            await websocket.close(code=4401)
            raise RuntimeError('Unauthorized websocket token')

        if payload.get('token_type') != 'access':
            await websocket.close(code=4401)
            raise RuntimeError('Unauthorized websocket token type')

        role = ensure_role(payload['role'])
        if role not in ADMIN_ROLES:
            await websocket.close(code=4403)
            raise RuntimeError('Forbidden websocket role')

        staff_id = str(payload['sub'])
        with SessionLocal() as db:
            account = db.get(StaffAccount, staff_id)
            if account is None or not account.is_active:
                await websocket.close(code=4401)
                raise RuntimeError('Inactive websocket account')

        return staff_id, str(payload.get('email') or 'unknown')

    if settings.legacy_admin_token_enabled and legacy_token == settings.admin_api_token:
        return 'legacy-admin-token', 'legacy-admin@local'

    await websocket.close(code=4401)
    raise RuntimeError('Missing websocket auth')


@router.websocket('/ws/events')
async def websocket_events(websocket: WebSocket, heartbeat_seconds: int = Query(default=30, ge=10, le=120)):
    try:
        staff_id, email = await _authorize_ws(websocket)
    except RuntimeError:
        return

    await hub.connect(websocket)
    await websocket.send_json(
        make_event(
            'system.ws.connected',
            {
                'staff_id': staff_id,
                'email': email,
                'heartbeat_seconds': heartbeat_seconds,
            },
        )
    )

    try:
        while True:
            message = await websocket.receive_text()
            if message.strip().lower() == 'ping':
                await websocket.send_json(make_event('system.ws.pong', {'email': email}))
    except WebSocketDisconnect:
        await hub.disconnect(websocket)
    except Exception:
        await hub.disconnect(websocket)
