# Darcbugs Backend (FastAPI)

Backend deploy root is `backend/`.

- Frontend: Vercel (`frontend/`)
- Backend API: Render or Railway (`backend/`)
- Database: Supabase Postgres
- Queue + realtime bus: Redis
- Async jobs: Celery worker + Celery beat

## Architecture

- FastAPI REST APIs (`/api/v1/...`)
- JWT authentication + role permissions for staff
- Legacy `x-admin-token` compatibility toggle for migration
- Supabase Postgres via SQLAlchemy
- Redis pub/sub event bus for real-time dashboard updates
- WebSocket streaming endpoint for operations dashboards
- Celery background processing for rental automation and async tasks
- Paystack initialize/verify/webhook support

## Environment

- Backend template: [`backend/.env.example`](/home/ksmo/darcbugs2026/backend/.env.example)
- Frontend template: [`frontend/.env.example`](/home/ksmo/darcbugs2026/frontend/.env.example)

Required backend vars (production):

- `SUPABASE_DB_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `FASTAPI_JWT_SECRET_KEY`
- `PAYSTACK_SECRET_KEY` (if payments enabled)
- `FASTAPI_REDIS_URL`

## Local Run

From repo root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cd backend
```

Initialize database schema (idempotent):

```bash
psql "$SUPABASE_DB_URL" -f backend/scripts/schema.sql
```

Run API:

```bash
uvicorn app.main:app --reload --port 8000
```

Run worker:

```bash
celery -A app.celery_app.celery_app worker --loglevel=info
```

Run beat:

```bash
celery -A app.celery_app.celery_app beat --loglevel=info
```

## Docker

Build image:

```bash
docker build -f backend/Dockerfile -t darcbugs-backend backend
```

Run API container:

```bash
docker run --env-file backend/.env -p 8000:8000 darcbugs-backend
```

Run full local stack:

```bash
cd backend && docker compose up --build
```

## Deploy

### Render

- Set service root directory to `backend/`, or use `backend/render.yaml`.
- Deploy 3 processes:
1. API
2. Worker
3. Beat
- Attach Redis.

### Railway

- Set service root directory to `backend/`.
- Use `backend/railway.toml` as reference.
- Create separate services for API / worker / beat.

## Core Endpoints

Auth:

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `GET /api/v1/auth/me`
- `POST /api/v1/auth/staff`
- `GET /api/v1/auth/staff`
- `POST /api/v1/auth/staff/{staff_id}/status`
- `POST /api/v1/auth/staff/{staff_id}/role`
- `GET /api/v1/auth/audit-logs`

Paystack:

- `POST /api/v1/payments/paystack/initialize`
- `GET /api/v1/payments/paystack/verify/{reference}`
- `POST /api/v1/payments/paystack/webhook`

System:

- `GET /api/v1/system/healthz`
- `GET /api/v1/system/runtime`
- `POST /api/v1/system/events/emit`
- `WS /api/v1/system/ws/events?token=<access_token>`

## Security Notes

- Rotate `FASTAPI_JWT_SECRET_KEY` regularly.
- Disable legacy mode after frontend migration:
  - `FASTAPI_LEGACY_ADMIN_TOKEN_ENABLED=false`
- Restrict CORS to exact frontend domains.
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only.

## Health Checks

- API: `GET /healthz` or `GET /api/v1/system/healthz`
- Celery: `celery -A app.celery_app.celery_app inspect ping`
