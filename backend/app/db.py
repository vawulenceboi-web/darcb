from __future__ import annotations

import os
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from .config import settings

is_sqlite = settings.database_url.startswith('sqlite')

connect_args: dict[str, object] = {}
engine_kwargs: dict[str, object] = {
    'future': True,
    'pool_pre_ping': True,
}

if is_sqlite:
    connect_args['check_same_thread'] = False
else:
    engine_kwargs['pool_size'] = settings.database_pool_size
    engine_kwargs['max_overflow'] = settings.database_max_overflow
    engine_kwargs['pool_timeout'] = settings.database_pool_timeout_seconds
    engine_kwargs['pool_recycle'] = settings.database_pool_recycle_seconds

    db_ssl = os.getenv('FASTAPI_DB_SSL', '').strip().lower() in {'1', 'true', 'yes', 'on'}
    if db_ssl and 'sslmode=' not in settings.database_url:
        connect_args['sslmode'] = 'require'

if connect_args:
    engine_kwargs['connect_args'] = connect_args

engine = create_engine(settings.database_url, **engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, future=True)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
