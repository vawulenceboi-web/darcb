'use client';

import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatVerificationStatus } from '@/lib/registration-status';

type OverviewPayload = {
  staff: {
    email: string;
    role: string;
  };
  metrics: {
    daily_income_ngn: number;
    rental_income_ngn: number;
    student_pending_verification: number;
    blocked_accounts: number;
    cards_unregistered: number;
    cards_active: number;
    active_rentals: number;
    overdue_rentals: number;
    pending_rental_approvals: number;
    inventory_total: number;
    inventory_available: number;
    inventory_rented: number;
    inventory_damaged: number;
    inventory_lost: number;
    outstanding_penalties_ngn: number;
    late_fees_collected_ngn: number;
  };
};

type RegistrationRecord = {
  id: string;
  full_name: string;
  matric_number: string;
  department: string;
  level: string;
  verification_status: string;
  restricted: boolean;
  deactivated: boolean;
  account_active: boolean;
  wallet: {
    balance_ngn: number;
  } | null;
};

type WalletAdjustmentRecord = {
  id: string;
  registration_id: string;
  delta_ngn: number;
  balance_before_ngn: number;
  balance_after_ngn: number;
  reason: string;
  adjusted_by: string;
  created_at: string;
};

type AccessCardRecord = {
  id: string;
  card_id: string;
  status: 'unregistered' | 'active' | 'blocked' | 'disabled' | 'lost';
  registration_id: string | null;
  last_scanned_at: string | null;
  created_at: string;
};

type RentalOrderRecord = {
  id: string;
  email: string;
  device_type: string;
  quantity: number;
  duration_days: number;
  total_with_deposit: number | null;
  total_amount: number | null;
  status: string;
  location_address: string;
  pickup_date: string;
  payment_method: string;
  created_at: string;
};

type InventoryUnitRecord = {
  id: string;
  unit_code: string;
  model_name: string;
  capacity_mah: number;
  status: 'available' | 'rented' | 'damaged' | 'lost' | 'maintenance';
  battery_health_percent: number;
  notes: string | null;
};

type StaffAccountRecord = {
  id: string;
  user_id: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type AuditLogRecord = {
  id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

const verificationStatusOptions = [
  'profile_submitted',
  'selfie_uploaded',
  'liveness_verified',
  'payment_pending',
  'pending_admin_approval',
  'approved',
  'rejected',
  'restricted',
  'deactivated',
] as const;

const staffRoles = [
  'super_admin',
  'verifier',
  'card_manager',
  'rental_manager',
  'wallet_manager',
  'analyst',
  'support',
] as const;

const cardStatuses = ['unregistered', 'active', 'blocked', 'disabled', 'lost'] as const;
const inventoryStatuses = ['available', 'rented', 'damaged', 'lost', 'maintenance'] as const;

async function parseJson<T>(res: Response): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (payload as { error?: string }).error || 'Request failed';
    throw new Error(message);
  }
  return payload as T;
}

export default function AdminDashboardPage() {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [walletAdjustments, setWalletAdjustments] = useState<WalletAdjustmentRecord[]>([]);
  const [cards, setCards] = useState<AccessCardRecord[]>([]);
  const [rentalOrders, setRentalOrders] = useState<RentalOrderRecord[]>([]);
  const [inventoryUnits, setInventoryUnits] = useState<InventoryUnitRecord[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccountRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const [studentStatusFilter, setStudentStatusFilter] = useState('pending_admin_approval');
  const [cardStatusFilter, setCardStatusFilter] = useState('');
  const [rentalStatusFilter, setRentalStatusFilter] = useState('pending');

  const [reviewNote, setReviewNote] = useState('');
  const [walletRegistrationId, setWalletRegistrationId] = useState('');
  const [walletDelta, setWalletDelta] = useState(1000);
  const [walletReason, setWalletReason] = useState('Wallet top-up by admin');

  const [cardRegistrationId, setCardRegistrationId] = useState('');
  const [cardActionNote, setCardActionNote] = useState('');
  const [scanPayload, setScanPayload] = useState('');
  const [scanChannel, setScanChannel] = useState<'pdf417' | 'qr' | 'manual'>('pdf417');
  const [scanResult, setScanResult] = useState<{
    is_valid: boolean;
    message: string;
    card_id: string | null;
    status: string | null;
  } | null>(null);

  const [newUnitCode, setNewUnitCode] = useState('');
  const [newUnitModel, setNewUnitModel] = useState('Darcbugs PB-10000');
  const [newUnitCapacity, setNewUnitCapacity] = useState(10000);
  const [newUnitBatteryHealth, setNewUnitBatteryHealth] = useState(100);
  const [newUnitNote, setNewUnitNote] = useState('');

  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<(typeof staffRoles)[number]>('support');
  const [staffIsActive, setStaffIsActive] = useState(true);

  const [isBusy, setIsBusy] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const topPendingStudents = useMemo(
    () => registrations.filter((item) => item.verification_status === 'pending_admin_approval'),
    [registrations]
  );

  const loadOverview = async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    const data = await parseJson<OverviewPayload>(res);
    setOverview(data);
  };

  const loadStudents = async () => {
    const query = studentStatusFilter
      ? `?status=${encodeURIComponent(studentStatusFilter)}`
      : '';
    const res = await fetch(`/api/admin/students${query}`, { cache: 'no-store' });
    const data = await parseJson<{
      registrations: RegistrationRecord[];
      walletAdjustments: WalletAdjustmentRecord[];
    }>(res);
    setRegistrations(data.registrations);
    setWalletAdjustments(data.walletAdjustments);
  };

  const loadCards = async () => {
    const query = cardStatusFilter ? `?status=${encodeURIComponent(cardStatusFilter)}` : '';
    const res = await fetch(`/api/admin/cards${query}`, { cache: 'no-store' });
    const data = await parseJson<{ cards: AccessCardRecord[] }>(res);
    setCards(data.cards);
  };

  const loadRentalApprovals = async () => {
    const query = rentalStatusFilter ? `?status=${encodeURIComponent(rentalStatusFilter)}` : '';
    const res = await fetch(`/api/admin/rental-approvals${query}`, { cache: 'no-store' });
    const data = await parseJson<{ orders: RentalOrderRecord[] }>(res);
    setRentalOrders(data.orders);
  };

  const loadInventory = async () => {
    const res = await fetch('/api/admin/inventory', { cache: 'no-store' });
    const data = await parseJson<{
      units: InventoryUnitRecord[];
    }>(res);
    setInventoryUnits(data.units);
  };

  const loadStaff = async () => {
    const res = await fetch('/api/admin/staff', { cache: 'no-store' });
    const data = await parseJson<{ staffAccounts: StaffAccountRecord[] }>(res);
    setStaffAccounts(data.staffAccounts);
  };

  const loadAuditLogs = async () => {
    const res = await fetch('/api/admin/audit-logs?limit=120', { cache: 'no-store' });
    const data = await parseJson<{ logs: AuditLogRecord[] }>(res);
    setAuditLogs(data.logs);
  };

  const loadAll = async () => {
    setIsLoading(true);
    setError('');
    try {
      await Promise.all([
        loadOverview(),
        loadStudents(),
        loadCards(),
        loadRentalApprovals(),
        loadInventory(),
        loadStaff(),
        loadAuditLogs(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setIsBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      setMessage(successMessage);
      await Promise.all([
        loadOverview(),
        loadStudents(),
        loadCards(),
        loadRentalApprovals(),
        loadInventory(),
        loadStaff(),
        loadAuditLogs(),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsBusy(false);
    }
  };

  const studentAction = async (
    action: 'approve' | 'reject' | 'set_state',
    registrationId: string,
    state?: 'active' | 'restricted' | 'deactivated'
  ) => {
    await runAction(async () => {
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          registrationId,
          state,
          note: reviewNote || null,
        }),
      });
      await parseJson(res);
    }, 'Student action completed');
  };

  const adjustWallet = async () => {
    if (!walletRegistrationId.trim()) {
      setError('Registration ID is required for wallet adjustment');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust_wallet',
          registrationId: walletRegistrationId.trim(),
          deltaNgn: Math.trunc(walletDelta),
          reason: walletReason,
        }),
      });
      await parseJson(res);
    }, 'Wallet adjusted');
  };

  const createCard = async () => {
    await runAction(async () => {
      const res = await fetch('/api/admin/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          includeQrCode: true,
          note: cardActionNote || null,
        }),
      });
      await parseJson(res);
    }, 'Access card issued');
  };

  const cardAction = async (
    action: 'activate' | 'status' | 'replace',
    cardId: string,
    status?: 'unregistered' | 'active' | 'blocked' | 'disabled' | 'lost'
  ) => {
    await runAction(async () => {
      const res = await fetch('/api/admin/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          cardId,
          status,
          includeQrCode: true,
          registrationId: cardRegistrationId || null,
          note: cardActionNote || null,
          reason: cardActionNote || 'Card replacement requested',
        }),
      });
      await parseJson(res);
    }, `Card ${action} completed`);
  };

  const validateScan = async () => {
    if (!scanPayload.trim()) {
      setError('Scanned payload is required');
      return;
    }

    setIsBusy(true);
    setError('');
    setMessage('');

    try {
      const res = await fetch('/api/admin/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'validate_scan',
          payload: scanPayload.trim(),
          scanChannel,
          scannerRef: 'Admin Dashboard Scanner',
        }),
      });
      const data = await parseJson<{ result: { is_valid: boolean; message: string; card_id: string | null; status: string | null } }>(res);
      setScanResult(data.result);
      setMessage('Scan validation completed');
      await Promise.all([loadCards(), loadAuditLogs()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setIsBusy(false);
    }
  };

  const setRentalStatus = async (
    orderId: string,
    status: 'approved' | 'active' | 'completed' | 'rejected'
  ) => {
    await runAction(async () => {
      const res = await fetch('/api/admin/rental-approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          status,
          note: reviewNote || null,
        }),
      });
      await parseJson(res);
    }, `Rental order set to ${status}`);
  };

  const createInventoryUnit = async () => {
    if (!newUnitCode.trim()) {
      setError('Unit code is required');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          unitCode: newUnitCode.trim(),
          modelName: newUnitModel.trim(),
          capacityMah: Math.trunc(newUnitCapacity),
          batteryHealthPercent: Math.trunc(newUnitBatteryHealth),
          status: 'available',
          note: newUnitNote || null,
        }),
      });
      await parseJson(res);
      setNewUnitCode('');
      setNewUnitNote('');
    }, 'Inventory unit added');
  };

  const setInventoryStatus = async (
    unitCode: string,
    status: 'available' | 'rented' | 'damaged' | 'lost' | 'maintenance'
  ) => {
    await runAction(async () => {
      const res = await fetch('/api/admin/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'status',
          unitCode,
          status,
          note: `Set by admin dashboard to ${status}`,
        }),
      });
      await parseJson(res);
    }, `Inventory ${unitCode} updated`);
  };

  const saveStaffRole = async () => {
    if (!staffEmail.trim()) {
      setError('Staff email is required');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/admin/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: staffEmail.trim(),
          role: staffRole,
          isActive: staffIsActive,
        }),
      });
      const data = await parseJson<{ staffAccounts: StaffAccountRecord[] }>(res);
      setStaffAccounts(data.staffAccounts);
    }, 'Staff role updated');
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Darcbugs Admin Control Center</h1>
        <p className="text-sm text-muted-foreground">
          Secure dashboard for student verification, cards, rentals, wallets, inventory, staff roles, and audit logs.
        </p>
        <div className="text-xs text-muted-foreground">
          Signed in as: <span className="font-medium text-foreground">{overview?.staff.email || '...'}</span>{' '}
          <Badge variant="secondary" className="ml-1">{overview?.staff.role || 'loading'}</Badge>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Realtime Analytics</CardTitle>
          <CardDescription>
            Daily income, active/overdue rentals, verification load, and operational queue size.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Daily Income</p>
              <p className="text-xl font-bold">₦{overview?.metrics.daily_income_ngn ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Active Rentals</p>
              <p className="text-xl font-bold">{overview?.metrics.active_rentals ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Overdue Rentals</p>
              <p className="text-xl font-bold">{overview?.metrics.overdue_rentals ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Pending Student Verification</p>
              <p className="text-xl font-bold">{overview?.metrics.student_pending_verification ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">Pending Rental Approvals</p>
              <p className="text-xl font-bold">{overview?.metrics.pending_rental_approvals ?? 0}</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <div className="rounded-lg border p-3 text-sm">
              <p className="text-muted-foreground">Daily Rental Income</p>
              <p className="font-semibold">₦{overview?.metrics.rental_income_ngn ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3 text-sm">
              <p className="text-muted-foreground">Blocked Accounts</p>
              <p className="font-semibold">{overview?.metrics.blocked_accounts ?? 0}</p>
            </div>
            <div className="rounded-lg border p-3 text-sm">
              <p className="text-muted-foreground">Late Fees Collected</p>
              <p className="font-semibold">₦{overview?.metrics.late_fees_collected_ngn ?? 0}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void loadAll()} disabled={isBusy || isLoading}>
              {isLoading ? 'Loading...' : 'Refresh Dashboard'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="students" className="space-y-4">
        <TabsList className="w-full overflow-x-auto justify-start">
          <TabsTrigger value="students">Students + Wallet</TabsTrigger>
          <TabsTrigger value="cards">Cards + Scan</TabsTrigger>
          <TabsTrigger value="rentals">Rental Approval</TabsTrigger>
          <TabsTrigger value="inventory">Power Bank Inventory</TabsTrigger>
          <TabsTrigger value="staff">Staff Roles</TabsTrigger>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="students" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Student Verification and Account Control</CardTitle>
              <CardDescription>
                Approve/reject registrations and block/unblock accounts.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <select
                  value={studentStatusFilter}
                  onChange={(e) => setStudentStatusFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="">all statuses</option>
                  {verificationStatusOptions.map((status) => (
                    <option key={status} value={status}>{formatVerificationStatus(status)}</option>
                  ))}
                </select>
                <Textarea
                  placeholder="Review note"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
                <Button type="button" variant="outline" onClick={() => void loadStudents()} disabled={isBusy}>
                  Refresh Students
                </Button>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {topPendingStudents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No pending students in current filter.</p>
                ) : (
                  topPendingStudents.map((student) => (
                    <div key={student.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{student.full_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {student.matric_number} · {student.department} · Level {student.level}
                          </p>
                        </div>
                        <Badge variant="secondary">{formatVerificationStatus(student.verification_status)}</Badge>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">
                        Wallet: ₦{student.wallet?.balance_ngn ?? 0} · Active: {student.account_active ? 'yes' : 'no'} · Restricted: {student.restricted ? 'yes' : 'no'}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" type="button" onClick={() => void studentAction('approve', student.id)} disabled={isBusy}>Approve</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void studentAction('reject', student.id)} disabled={isBusy}>Reject</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void studentAction('set_state', student.id, 'restricted')} disabled={isBusy}>Block</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void studentAction('set_state', student.id, 'active')} disabled={isBusy}>Unblock</Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Wallet Management</CardTitle>
              <CardDescription>Credit/debit student wallets after admin approval flow.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <Input
                  placeholder="Registration ID"
                  value={walletRegistrationId}
                  onChange={(e) => setWalletRegistrationId(e.target.value)}
                />
                <Input
                  type="number"
                  placeholder="Delta in NGN"
                  value={walletDelta}
                  onChange={(e) => setWalletDelta(Number(e.target.value) || 0)}
                />
                <Input
                  placeholder="Adjustment reason"
                  value={walletReason}
                  onChange={(e) => setWalletReason(e.target.value)}
                />
                <Button type="button" onClick={() => void adjustWallet()} disabled={isBusy}>Apply Wallet Adjustment</Button>
              </div>

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {walletAdjustments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No wallet adjustments logged yet.</p>
                ) : (
                  walletAdjustments.slice(0, 40).map((item) => (
                    <div key={item.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-medium">{item.registration_id}</p>
                      <p className="text-muted-foreground">
                        {item.delta_ngn >= 0 ? '+' : ''}{item.delta_ngn} · {item.balance_before_ngn} → {item.balance_after_ngn}
                      </p>
                      <p className="text-xs text-muted-foreground">{item.reason} · {new Date(item.created_at).toLocaleString()}</p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cards" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Card Activation and Status Control</CardTitle>
              <CardDescription>
                Activate cards, block/disable/lost transitions, and replacements.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <Input
                  placeholder="Registration ID (for activation)"
                  value={cardRegistrationId}
                  onChange={(e) => setCardRegistrationId(e.target.value)}
                />
                <Input
                  placeholder="Card note / replacement reason"
                  value={cardActionNote}
                  onChange={(e) => setCardActionNote(e.target.value)}
                />
                <select
                  value={cardStatusFilter}
                  onChange={(e) => setCardStatusFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="">all card statuses</option>
                  {cardStatuses.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
                <Button type="button" variant="outline" onClick={() => void loadCards()} disabled={isBusy}>Refresh Cards</Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={() => void createCard()} disabled={isBusy}>Issue New Card</Button>
              </div>

              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                {cards.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No cards found for current filter.</p>
                ) : (
                  cards.slice(0, 80).map((card) => (
                    <div key={card.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{card.card_id}</p>
                          <p className="text-xs text-muted-foreground">
                            status: {card.status} · registration: {card.registration_id || 'none'}
                          </p>
                        </div>
                        <Badge>{card.status}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" type="button" onClick={() => void cardAction('activate', card.card_id)} disabled={isBusy}>Activate</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void cardAction('status', card.card_id, 'blocked')} disabled={isBusy}>Block</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void cardAction('status', card.card_id, 'disabled')} disabled={isBusy}>Disable</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void cardAction('status', card.card_id, 'active')} disabled={isBusy}>Set Active</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void cardAction('replace', card.card_id)} disabled={isBusy}>Replace</Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>QR / PDF417 Scan Validation</CardTitle>
              <CardDescription>
                Validate scanned payloads with backend card verification logic.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <Input
                  placeholder="Scanned payload"
                  value={scanPayload}
                  onChange={(e) => setScanPayload(e.target.value)}
                />
                <select
                  value={scanChannel}
                  onChange={(e) => setScanChannel(e.target.value as 'pdf417' | 'qr' | 'manual')}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="pdf417">pdf417</option>
                  <option value="qr">qr</option>
                  <option value="manual">manual</option>
                </select>
                <Button type="button" onClick={() => void validateScan()} disabled={isBusy}>Validate Scan</Button>
              </div>

              {scanResult ? (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">{scanResult.is_valid ? 'Valid Scan' : 'Invalid Scan'}</p>
                  <p className="text-muted-foreground">{scanResult.message}</p>
                  <p className="text-xs text-muted-foreground">Card: {scanResult.card_id || 'n/a'} · Status: {scanResult.status || 'n/a'}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rentals" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Rental Approval Queue</CardTitle>
              <CardDescription>
                Approve or reject rental requests and move approved orders into active/completed states.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-3">
                <select
                  value={rentalStatusFilter}
                  onChange={(e) => setRentalStatusFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="">all rental statuses</option>
                  <option value="pending">pending</option>
                  <option value="approved">approved</option>
                  <option value="active">active</option>
                  <option value="completed">completed</option>
                  <option value="rejected">rejected</option>
                </select>
                <Button type="button" variant="outline" onClick={() => void loadRentalApprovals()} disabled={isBusy}>Refresh Rental Queue</Button>
              </div>

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {rentalOrders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No rental orders in this filter.</p>
                ) : (
                  rentalOrders.map((order) => (
                    <div key={order.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{order.device_type} × {order.quantity}</p>
                          <p className="text-xs text-muted-foreground">
                            {order.email} · {order.location_address}
                          </p>
                        </div>
                        <Badge>{order.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Duration {order.duration_days} days · Total ₦{order.total_with_deposit ?? order.total_amount ?? 0}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" type="button" onClick={() => void setRentalStatus(order.id, 'approved')} disabled={isBusy}>Approve</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void setRentalStatus(order.id, 'active')} disabled={isBusy}>Set Active</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void setRentalStatus(order.id, 'completed')} disabled={isBusy}>Complete</Button>
                        <Button size="sm" variant="outline" type="button" onClick={() => void setRentalStatus(order.id, 'rejected')} disabled={isBusy}>Reject</Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Power Bank Inventory</CardTitle>
              <CardDescription>Add units and update lifecycle status in real time.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-5">
                <Input placeholder="Unit code" value={newUnitCode} onChange={(e) => setNewUnitCode(e.target.value)} />
                <Input placeholder="Model" value={newUnitModel} onChange={(e) => setNewUnitModel(e.target.value)} />
                <Input type="number" placeholder="Capacity" value={newUnitCapacity} onChange={(e) => setNewUnitCapacity(Number(e.target.value) || 1000)} />
                <Input type="number" placeholder="Battery health" value={newUnitBatteryHealth} onChange={(e) => setNewUnitBatteryHealth(Number(e.target.value) || 0)} />
                <Button type="button" onClick={() => void createInventoryUnit()} disabled={isBusy}>Add Unit</Button>
              </div>
              <Input placeholder="Note" value={newUnitNote} onChange={(e) => setNewUnitNote(e.target.value)} />

              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {inventoryUnits.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No inventory units loaded.</p>
                ) : (
                  inventoryUnits.map((unit) => (
                    <div key={unit.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{unit.unit_code}</p>
                          <p className="text-xs text-muted-foreground">
                            {unit.model_name} · {unit.capacity_mah}mAh · health {unit.battery_health_percent}%
                          </p>
                        </div>
                        <Badge>{unit.status}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {inventoryStatuses.map((status) => (
                          <Button
                            key={status}
                            size="sm"
                            variant="outline"
                            type="button"
                            onClick={() => void setInventoryStatus(unit.unit_code, status)}
                            disabled={isBusy}
                          >
                            {status}
                          </Button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="staff" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Staff Account Roles</CardTitle>
              <CardDescription>Grant role-based access for Darcbugs operations staff.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <Input placeholder="Staff user email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as (typeof staffRoles)[number])}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  {staffRoles.map((role) => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                  <input type="checkbox" checked={staffIsActive} onChange={(e) => setStaffIsActive(e.target.checked)} />
                  Active account
                </label>
                <Button type="button" onClick={() => void saveStaffRole()} disabled={isBusy}>Save Role</Button>
              </div>

              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {staffAccounts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No staff accounts configured yet.</p>
                ) : (
                  staffAccounts.map((item) => (
                    <div key={item.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-medium">{item.email}</p>
                      <p className="text-muted-foreground">Role: {item.role} · Active: {item.is_active ? 'yes' : 'no'}</p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Audit Logs</CardTitle>
              <CardDescription>Tracked admin actions across verification, cards, rentals, wallet, staff, and audit controls.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {auditLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit log entries found.</p>
              ) : (
                auditLogs.map((entry) => (
                  <div key={entry.id} className="rounded-lg border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{entry.action}</p>
                      <Badge variant="secondary">{entry.entity_type}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {entry.actor_email} · {entry.entity_id || 'n/a'} · {new Date(entry.created_at).toLocaleString()}
                    </p>
                    {entry.details ? (
                      <pre className="mt-2 overflow-x-auto rounded bg-muted p-2 text-xs">{JSON.stringify(entry.details, null, 2)}</pre>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
