export type CardStatus = 'unregistered' | 'active' | 'blocked' | 'disabled' | 'lost';
export type ScanChannel = 'pdf417' | 'qr' | 'manual';

export type AccessCard = {
  id: string;
  card_id: string;
  token: string;
  has_qr_code: boolean;
  status: CardStatus;
  registration_id: string | null;
  replacement_for_card_id: string | null;
  replaced_by_card_id: string | null;
  last_scanned_at: string | null;
  activated_by: string | null;
  activated_at: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};

export type AccessCardCreateResponse = {
  card: AccessCard;
  pdf417_payload: string;
  qr_payload: string | null;
  internal_verification_code: string;
  pdf417_image_data_url: string | null;
  qr_image_data_url: string | null;
};

export type AccessCardScanLog = {
  id: string;
  card_pk: string | null;
  scanned_card_id: string | null;
  scanned_token: string | null;
  scan_channel: ScanChannel;
  scanner_ref: string | null;
  is_valid: boolean;
  card_status_at_scan: CardStatus | null;
  message: string;
  created_at: string;
};

export type CardValidationResult = {
  is_valid: boolean;
  message: string;
  card_id: string | null;
  status: CardStatus | null;
  last_scanned_at: string | null;
};

const API_BASE =
  process.env.NEXT_PUBLIC_FASTAPI_BASE_URL?.replace(/\/$/, '') ||
  'http://localhost:8000/api/v1';

function apiUrl(path: string) {
  return `${API_BASE}${path}`;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { detail?: string; error?: string }).detail ||
      (data as { detail?: string; error?: string }).error ||
      'Request failed';
    throw new Error(message);
  }
  return data as T;
}

export async function adminCreateAccessCard(args: {
  token: string;
  includeQrCode: boolean;
  note?: string;
}) {
  const res = await fetch(apiUrl('/admin/cards/'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      include_qr_code: args.includeQrCode,
      note: args.note || null,
    }),
  });

  return parseJson<AccessCardCreateResponse>(res);
}

export async function adminListAccessCards(args: {
  token: string;
  status?: CardStatus;
  registrationId?: string;
}) {
  const params = new URLSearchParams();
  if (args.status) {
    params.set('status_filter', args.status);
  }
  if (args.registrationId) {
    params.set('registration_id', args.registrationId);
  }

  const query = params.toString();
  const res = await fetch(apiUrl(`/admin/cards/${query ? `?${query}` : ''}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });

  return parseJson<AccessCard[]>(res);
}

export async function adminActivateAccessCard(args: {
  token: string;
  cardId: string;
  reviewedBy: string;
  registrationId?: string;
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/cards/${args.cardId}/activate`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      reviewed_by: args.reviewedBy,
      registration_id: args.registrationId || null,
      note: args.note || null,
    }),
  });

  return parseJson<AccessCard>(res);
}

export async function adminUpdateAccessCardStatus(args: {
  token: string;
  cardId: string;
  status: CardStatus;
  reviewedBy: string;
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/cards/${args.cardId}/status`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      status: args.status,
      reviewed_by: args.reviewedBy,
      note: args.note || null,
    }),
  });

  return parseJson<AccessCard>(res);
}

export async function adminReplaceAccessCard(args: {
  token: string;
  cardId: string;
  reviewedBy: string;
  includeQrCode: boolean;
  reason: string;
}) {
  const res = await fetch(apiUrl(`/admin/cards/${args.cardId}/replace`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      reviewed_by: args.reviewedBy,
      include_qr_code: args.includeQrCode,
      reason: args.reason,
    }),
  });

  return parseJson<AccessCardCreateResponse>(res);
}

export async function adminListAccessCardScans(args: {
  token: string;
  cardId: string;
  limit?: number;
}) {
  const params = new URLSearchParams();
  if (args.limit) {
    params.set('limit', String(args.limit));
  }

  const query = params.toString();
  const res = await fetch(apiUrl(`/admin/cards/${args.cardId}/scans${query ? `?${query}` : ''}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });

  return parseJson<AccessCardScanLog[]>(res);
}

export async function validateAccessCard(args: {
  payload: string;
  scanChannel?: ScanChannel;
  scannerRef?: string;
}) {
  const res = await fetch(apiUrl('/cards/validate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payload: args.payload,
      scan_channel: args.scanChannel || 'manual',
      scanner_ref: args.scannerRef || null,
    }),
  });

  return parseJson<CardValidationResult>(res);
}
