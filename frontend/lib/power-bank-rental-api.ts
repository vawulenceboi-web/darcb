import type { VerificationStatus } from './student-registration-api';

export type RentalStatus = 'active' | 'overdue' | 'returned' | 'damaged' | 'lost';
export type PowerBankUnitStatus = 'available' | 'rented' | 'damaged' | 'lost' | 'maintenance';
export type ReturnCondition = 'good' | 'damaged' | 'lost';
export type PenaltyStatus = 'outstanding' | 'cleared';
export type ScanChannel = 'pdf417' | 'qr' | 'manual';
export type RentalIncidentType = 'damaged' | 'lost' | 'other';
export type RentalNotificationCategory =
  | 'due_reminder'
  | 'overdue_alert'
  | 'late_fee_deduction'
  | 'penalty_update'
  | 'account_restriction'
  | 'lost_escalation';

export type RentalEligibility = {
  allowed: boolean;
  message: string;
  registration_id: string | null;
  card_id: string | null;
  verification_status: VerificationStatus | null;
  wallet_balance_ngn: number | null;
  active_rentals: number;
  outstanding_penalties_ngn: number;
  blocked_account: boolean;
  requires_card_pin: boolean;
};

export type PowerBankRental = {
  id: string;
  registration_id: string;
  card_pk: string;
  power_bank_unit_id: string;
  power_bank_unit_code: string;
  status: RentalStatus;
  started_at: string;
  due_at: string;
  returned_at: string | null;
  last_status_at: string;
  base_fee_ngn: number;
  late_fee_per_hour_ngn: number;
  late_fee_deducted_ngn: number;
  total_deducted_ngn: number;
  return_condition: ReturnCondition | null;
  notes: string | null;
  is_overdue: boolean;
  overdue_minutes: number;
  countdown_seconds: number;
  created_at: string;
  updated_at: string;
};

export type RentalPenalty = {
  id: string;
  registration_id: string;
  rental_id: string | null;
  amount_ngn: number;
  reason: string;
  status: PenaltyStatus;
  created_at: string;
  cleared_at: string | null;
};

export type RentalIncident = {
  id: string;
  rental_id: string;
  incident_type: RentalIncidentType;
  report_note: string;
  reported_by: string | null;
  created_at: string;
};

export type RentalPenaltyEvent = {
  id: string;
  registration_id: string;
  rental_id: string | null;
  penalty_id: string | null;
  event_type: string;
  amount_ngn: number;
  note: string;
  created_at: string;
};

export type RentalNotification = {
  id: string;
  registration_id: string;
  rental_id: string | null;
  category: RentalNotificationCategory;
  title: string;
  message: string;
  dedupe_key: string | null;
  metadata_json: string | null;
  is_read: boolean;
  created_at: string;
  read_at: string | null;
};

export type PowerBankUnit = {
  id: string;
  unit_code: string;
  model_name: string;
  capacity_mah: number;
  status: PowerBankUnitStatus;
  battery_health_percent: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type RentalDashboard = {
  active_rentals: number;
  overdue_rentals: number;
  returned_today: number;
  damaged_or_lost_today: number;
  outstanding_penalties_ngn: number;
  late_fees_collected_ngn: number;
  inventory_total: number;
  inventory_available: number;
  inventory_rented: number;
  inventory_damaged: number;
  inventory_lost: number;
  recent_rentals: PowerBankRental[];
};

export type RentalAutomationRun = {
  processed_rentals: number;
  reminders_sent: number;
  overdue_marked: number;
  late_fee_charges: number;
  penalties_updated: number;
  restrictions_applied: number;
  lost_escalations: number;
  notifications_created: number;
  timestamp: string;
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

export async function checkRentalEligibility(args: {
  scanPayload: string;
  scannerRef?: string;
  scanChannel?: ScanChannel;
}) {
  const res = await fetch(apiUrl('/rentals/eligibility'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scan_payload: args.scanPayload,
      scanner_ref: args.scannerRef || null,
      scan_channel: args.scanChannel || 'pdf417',
    }),
  });

  return parseJson<RentalEligibility>(res);
}

export async function startPowerBankRental(args: {
  scanPayload: string;
  accessCardPin: string;
  powerBankUnitCode: string;
  rentalHours: number;
  baseFeeNgn: number;
  lateFeePerHourNgn: number;
  scannerRef?: string;
  scanChannel?: ScanChannel;
  note?: string;
}) {
  const res = await fetch(apiUrl('/rentals/start'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      scan_payload: args.scanPayload,
      access_card_pin: args.accessCardPin,
      power_bank_unit_code: args.powerBankUnitCode,
      rental_hours: args.rentalHours,
      base_fee_ngn: args.baseFeeNgn,
      late_fee_per_hour_ngn: args.lateFeePerHourNgn,
      scanner_ref: args.scannerRef || null,
      scan_channel: args.scanChannel || 'pdf417',
      note: args.note || null,
    }),
  });

  return parseJson<PowerBankRental>(res);
}

export async function returnPowerBankRental(args: {
  rentalId: string;
  condition: ReturnCondition;
  note?: string;
  additionalFeeNgn?: number;
  confirmedBy?: string;
}) {
  const res = await fetch(apiUrl(`/rentals/${args.rentalId}/return`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      condition: args.condition,
      note: args.note || null,
      additional_fee_ngn: args.additionalFeeNgn || 0,
      confirmed_by: args.confirmedBy || null,
    }),
  });

  return parseJson<PowerBankRental>(res);
}

export async function reportRentalIncident(args: {
  rentalId: string;
  incidentType: RentalIncidentType;
  reportNote: string;
  reportedBy?: string;
}) {
  const res = await fetch(apiUrl(`/rentals/${args.rentalId}/report-incident`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      incident_type: args.incidentType,
      report_note: args.reportNote,
      reported_by: args.reportedBy || null,
    }),
  });

  return parseJson<RentalIncident>(res);
}

export async function getRentalHistory(registrationId: string) {
  const res = await fetch(apiUrl(`/rentals/history/${registrationId}`), {
    method: 'GET',
  });
  return parseJson<PowerBankRental[]>(res);
}

export async function getRentalPenalties(registrationId: string, statusFilter?: PenaltyStatus) {
  const params = new URLSearchParams();
  if (statusFilter) {
    params.set('status_filter', statusFilter);
  }

  const query = params.toString();
  const res = await fetch(apiUrl(`/rentals/penalties/${registrationId}${query ? `?${query}` : ''}`), {
    method: 'GET',
  });
  return parseJson<RentalPenalty[]>(res);
}

export async function getRentalPenaltyHistory(registrationId: string, limit = 200) {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  const res = await fetch(apiUrl(`/rentals/penalties/${registrationId}/history?${params.toString()}`), {
    method: 'GET',
  });
  return parseJson<RentalPenaltyEvent[]>(res);
}

export async function getRentalNotifications(registrationId: string, args?: { unreadOnly?: boolean; limit?: number }) {
  const params = new URLSearchParams();
  if (args?.unreadOnly) {
    params.set('unread_only', 'true');
  }
  if (args?.limit) {
    params.set('limit', String(args.limit));
  }

  const query = params.toString();
  const res = await fetch(
    apiUrl(`/rentals/notifications/${registrationId}${query ? `?${query}` : ''}`),
    {
      method: 'GET',
    }
  );
  return parseJson<RentalNotification[]>(res);
}

export async function markRentalNotificationRead(notificationId: string) {
  const res = await fetch(apiUrl(`/rentals/notifications/${notificationId}/read`), {
    method: 'POST',
  });
  return parseJson<RentalNotification>(res);
}

export async function adminCreatePowerBankUnit(args: {
  token: string;
  unitCode: string;
  modelName: string;
  capacityMah: number;
  batteryHealthPercent?: number;
  status?: PowerBankUnitStatus;
  notes?: string;
}) {
  const res = await fetch(apiUrl('/admin/rentals/inventory'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      unit_code: args.unitCode,
      model_name: args.modelName,
      capacity_mah: args.capacityMah,
      battery_health_percent: args.batteryHealthPercent ?? 100,
      status: args.status || 'available',
      notes: args.notes || null,
    }),
  });

  return parseJson<PowerBankUnit>(res);
}

export async function adminListPowerBankUnits(args: {
  token: string;
  statusFilter?: PowerBankUnitStatus;
}) {
  const params = new URLSearchParams();
  if (args.statusFilter) {
    params.set('status_filter', args.statusFilter);
  }

  const query = params.toString();
  const res = await fetch(apiUrl(`/admin/rentals/inventory${query ? `?${query}` : ''}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });
  return parseJson<PowerBankUnit[]>(res);
}

export async function adminUpdatePowerBankUnitStatus(args: {
  token: string;
  unitCode: string;
  status: PowerBankUnitStatus;
  notes?: string;
}) {
  const res = await fetch(apiUrl(`/admin/rentals/inventory/${args.unitCode}/status`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': args.token,
    },
    body: JSON.stringify({
      status: args.status,
      notes: args.notes || null,
    }),
  });
  return parseJson<PowerBankUnit>(res);
}

export async function adminGetRentalDashboard(token: string) {
  const res = await fetch(apiUrl('/admin/rentals/dashboard'), {
    method: 'GET',
    headers: { 'x-admin-token': token },
  });
  return parseJson<RentalDashboard>(res);
}

export async function adminRunRentalAutomation(token: string) {
  const res = await fetch(apiUrl('/admin/rentals/automation/run'), {
    method: 'POST',
    headers: { 'x-admin-token': token },
  });
  return parseJson<RentalAutomationRun>(res);
}

export async function adminListAllRentals(args: {
  token: string;
  registrationId?: string;
  statusFilter?: RentalStatus;
  limit?: number;
}) {
  const params = new URLSearchParams();
  if (args.registrationId) {
    params.set('registration_id', args.registrationId);
  }
  if (args.statusFilter) {
    params.set('status_filter', args.statusFilter);
  }
  if (args.limit) {
    params.set('limit', String(args.limit));
  }

  const query = params.toString();
  const res = await fetch(apiUrl(`/admin/rentals/history${query ? `?${query}` : ''}`), {
    method: 'GET',
    headers: { 'x-admin-token': args.token },
  });
  return parseJson<PowerBankRental[]>(res);
}
