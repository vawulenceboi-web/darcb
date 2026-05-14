import 'server-only';

const FASTAPI_BASE = (
  process.env.FASTAPI_BASE_URL ||
  process.env.NEXT_PUBLIC_FASTAPI_BASE_URL ||
  'http://localhost:8000/api/v1'
).replace(/\/$/, '');

const FASTAPI_ADMIN_TOKEN = process.env.FASTAPI_ADMIN_API_TOKEN || '';

function toUrl(path: string) {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${FASTAPI_BASE}${normalized}`;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (payload as { detail?: string; error?: string }).detail ||
      (payload as { detail?: string; error?: string }).error ||
      'FastAPI request failed';
    throw new Error(message);
  }
  return payload as T;
}

export async function fastapiAdminRequest<T>(path: string, init?: RequestInit) {
  if (!FASTAPI_ADMIN_TOKEN) {
    throw new Error('FASTAPI_ADMIN_API_TOKEN is not configured');
  }

  const res = await fetch(toUrl(path), {
    ...init,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': FASTAPI_ADMIN_TOKEN,
      ...(init?.headers ?? {}),
    },
  });

  return parseResponse<T>(res);
}

export async function fastapiPublicRequest<T>(path: string, init?: RequestInit) {
  const res = await fetch(toUrl(path), {
    ...init,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  return parseResponse<T>(res);
}
