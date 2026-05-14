# Darcbugs Monorepo

Project is now split for independent deployment:

- `frontend/` -> Next.js app (deploy to Vercel with root directory set to `frontend`)
- `backend/` -> FastAPI app (deploy to Render/Railway with root directory set to `backend`)

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Environment template: `frontend/.env.example`

## Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cd backend
uvicorn app.main:app --reload --port 8000
```

Environment template: `backend/.env.example`
