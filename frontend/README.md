# Darcbugs Frontend (Next.js)

Frontend deploy root is `frontend/`.

## Deploy (Vercel)

- Set **Root Directory** to `frontend`
- Build command: `npm run build`
- Output: Next.js default

## Environment

Use [`frontend/.env.example`](/home/ksmo/darcbugs2026/frontend/.env.example) as template.

Critical vars:

- `NEXT_PUBLIC_FASTAPI_BASE_URL`
- `FASTAPI_BASE_URL`
- `FASTAPI_ADMIN_API_TOKEN` (server-side proxy to backend admin routes)
- `DATABASE_URL`, `AUTH_SECRET`

## Local Run

```bash
cd frontend
npm install
npm run dev
```
