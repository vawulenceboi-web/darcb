from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import SessionLocal, engine
from .events import event_bus, hub
from .models import Base
from .rental_automation import start_rental_automation_worker, stop_rental_automation_worker
from .runtime_schema import ensure_runtime_schema
from .routers import access_cards, admin, auth, payments, power_bank_rentals, registrations, system
from .routers.auth import bootstrap_default_super_admin


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_runtime_schema(engine)
    settings.registration_capture_dir.mkdir(parents=True, exist_ok=True)

    with SessionLocal() as db:
        bootstrap_default_super_admin(db)

    if settings.rental_automation_enabled:
        start_rental_automation_worker()

    await event_bus.start(hub.broadcast_json)

    try:
        yield
    finally:
        stop_rental_automation_worker()
        await event_bus.stop()


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

app.include_router(registrations.router, prefix=settings.api_prefix)
app.include_router(admin.router, prefix=settings.api_prefix)
app.include_router(access_cards.router, prefix=settings.api_prefix)
app.include_router(access_cards.admin_router, prefix=settings.api_prefix)
app.include_router(power_bank_rentals.router, prefix=settings.api_prefix)
app.include_router(power_bank_rentals.admin_router, prefix=settings.api_prefix)
app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(payments.router, prefix=settings.api_prefix)
app.include_router(system.router, prefix=settings.api_prefix)


@app.get('/healthz')
def health_check() -> dict[str, str]:
    return {'status': 'ok'}
