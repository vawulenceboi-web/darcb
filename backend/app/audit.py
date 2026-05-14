from __future__ import annotations

import json
from typing import Any

from sqlalchemy.orm import Session

from .deps import AuthPrincipal
from .models import AdminAuditLog


def create_audit_log(
    db: Session,
    *,
    actor: AuthPrincipal,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> AdminAuditLog:
    item = AdminAuditLog(
        actor_id=None if actor.is_legacy else actor.id,
        actor_email=actor.email,
        actor_role=actor.role,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        metadata_json=json.dumps(metadata or {}, ensure_ascii=True),
    )
    db.add(item)
    return item
