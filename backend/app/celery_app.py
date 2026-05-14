from __future__ import annotations

from celery import Celery
from celery.schedules import schedule

from .config import settings
from .rental_automation import run_automation_cycle_once

celery_app = Celery(
    'darcbugs-backend',
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)

celery_app.conf.update(
    task_serializer='json',
    result_serializer='json',
    accept_content=['json'],
    timezone='UTC',
    enable_utc=True,
)

celery_app.conf.beat_schedule = {
    'rental-automation-cycle': {
        'task': 'darcbugs.rentals.process_overdue_cycle',
        'schedule': schedule(run_every=settings.celery_rental_automation_schedule_seconds),
    }
}


@celery_app.task(name='darcbugs.rentals.process_overdue_cycle')
def process_overdue_cycle_task() -> dict[str, int]:
    return run_automation_cycle_once()


@celery_app.task(name='darcbugs.system.ping')
def ping_task() -> dict[str, str]:
    return {'status': 'ok'}
