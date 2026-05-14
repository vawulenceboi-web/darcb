export type VerificationStatus =
  | 'profile_submitted'
  | 'selfie_uploaded'
  | 'liveness_verified'
  | 'payment_pending'
  | 'pending_admin_approval'
  | 'approved'
  | 'rejected'
  | 'restricted'
  | 'deactivated';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed';
export type KycStatus =
  | 'not_started'
  | 'session_created'
  | 'pending'
  | 'verified'
  | 'failed'
  | 'review_required';

export type RestrictionType = 'restriction' | 'deactivation';
export type RestrictionRequestStatus = 'pending' | 'approved' | 'rejected';

export type StudentRegistration = {
  id: string;
  registration_id: string;
  full_name: string;
  phone_number: string;
  department: string;
  level: string;
  matric_number: string;
  hostel_address: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  kyc: {
    provider: string | null;
    session_id: string | null;
    reference: string | null;
    status: KycStatus;
    verification_url: string | null;
    last_error: string | null;
    verified_at: string | null;
    payload: Record<string, unknown> | null;
  };
  registration_fee_ngn: number;
  payment_status: PaymentStatus;
  payment_reference: string | null;
  verification_status: VerificationStatus;
  account_active: boolean;
  restricted: boolean;
  deactivated: boolean;
  admin_reviewed_by: string | null;
  admin_note: string | null;
  admin_reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  has_access_card_pin: boolean;
  wallet: {
    id: string;
    registration_id: string;
    balance_ngn: number;
    currency: string;
    created_at: string;
    updated_at: string;
  } | null;
};

export type RestrictionRequest = {
  id: string;
  registration_id: string;
  request_type: RestrictionType;
  reason: string;
  status: RestrictionRequestStatus;
  reviewed_by: string | null;
  reviewed_note: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const API_BASE =
  process.env.NEXT_PUBLIC_FASTAPI_BASE_URL?.replace(/\/$/, '') ||
  'http://localhost:8000/api/v1';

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

function apiUrl(path: string) {
  return `${API_BASE}${path}`;
}

export async function getStudentRegistration(registrationId: string) {
  const res = await fetch(apiUrl(`/registrations/${registrationId}`), {
    method: 'GET',
  });
  return parseJson<StudentRegistration>(res);
}

export async function submitRegistrationLiveVerification(args: {
  registrationId: string;
  imageDataUrl: string;
  clientBlurScore?: number | null;
  clientFaceCount?: number | null;
}) {
  const res = await fetch(apiUrl(`/registrations/${args.registrationId}/live-verification`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_data_url: args.imageDataUrl,
      client_blur_score: args.clientBlurScore ?? null,
      client_face_count: args.clientFaceCount ?? null,
    }),
  });

  return parseJson<StudentRegistration>(res);
}

export async function initiateRegistrationPayment(registrationId: string) {
  const res = await fetch(apiUrl(`/registrations/${registrationId}/payment/initiate`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'mockpay' }),
  });

  return parseJson<{
    registration_id: string;
    reference: string;
    provider: string;
    amount_ngn: number;
    status: string;
  }>(res);
}

export async function confirmRegistrationPayment(args: {
  registrationId: string;
  reference: string;
  status: 'paid' | 'failed';
}) {
  const res = await fetch(apiUrl(`/registrations/${args.registrationId}/payment/confirm`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: args.reference, status: args.status }),
  });

  return parseJson<{
    registration_id: string;
    reference: string;
    payment_status: PaymentStatus;
    verification_status: VerificationStatus;
  }>(res);
}

export async function createRestrictionRequest(args: {
  registrationId: string;
  requestType: RestrictionType;
  reason: string;
}) {
  const res = await fetch(apiUrl(`/registrations/${args.registrationId}/restriction-requests`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_type: args.requestType, reason: args.reason }),
  });

  return parseJson<RestrictionRequest>(res);
}

export async function listRestrictionRequests(registrationId: string) {
  const res = await fetch(apiUrl(`/registrations/${registrationId}/restriction-requests`), {
    method: 'GET',
  });

  return parseJson<RestrictionRequest[]>(res);
}

export async function adminListRegistrations(args: {
  token: string;
  status?: VerificationStatus;
}) {
  const statusPart = args.status ? `?verification_status=${encodeURIComponent(args.status)}` : '';
  const res = await fetch(apiUrl(`/admin/registrations${statusPart}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });

  return parseJson<StudentRegistration[]>(res);
}

export async function adminApproveRegistration(args: {
  token: string;
  registrationId: string;
  reviewedBy: string;
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/registrations/${args.registrationId}/approve`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({ reviewed_by: args.reviewedBy, note: args.note || null }),
  });

  return parseJson<StudentRegistration>(res);
}

export async function adminRejectRegistration(args: {
  token: string;
  registrationId: string;
  reviewedBy: string;
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/registrations/${args.registrationId}/reject`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({ reviewed_by: args.reviewedBy, note: args.note || null }),
  });

  return parseJson<StudentRegistration>(res);
}

export async function adminUpdateRegistrationState(args: {
  token: string;
  registrationId: string;
  reviewedBy: string;
  state: 'active' | 'restricted' | 'deactivated';
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/registrations/${args.registrationId}/state`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      state: args.state,
      reviewed_by: args.reviewedBy,
      note: args.note || null,
    }),
  });

  return parseJson<StudentRegistration>(res);
}

export async function adminListRestrictionRequests(args: {
  token: string;
  status?: RestrictionRequestStatus;
}) {
  const statusPart = args.status ? `?request_status=${encodeURIComponent(args.status)}` : '';
  const res = await fetch(apiUrl(`/admin/restriction-requests${statusPart}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });

  return parseJson<RestrictionRequest[]>(res);
}

export async function adminResolveRestrictionRequest(args: {
  token: string;
  requestId: string;
  reviewedBy: string;
  decision: 'approved' | 'rejected';
  note?: string;
}) {
  const res = await fetch(apiUrl(`/admin/restriction-requests/${args.requestId}/resolve`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      decision: args.decision,
      reviewed_by: args.reviewedBy,
      note: args.note || null,
    }),
  });

  return parseJson<RestrictionRequest>(res);
}
