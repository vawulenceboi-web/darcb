'use client';

import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatVerificationStatus } from '@/lib/registration-status';

type StaffSession = {
  staff: {
    userId: string;
    email: string;
    role: string;
    isActive: boolean;
    permissions: string[];
  };
};

type Overview = {
  staff: {
    email: string;
    role: string;
  };
  metrics: {
    active_rentals: number;
    overdue_rentals: number;
    inventory_available: number;
    pending_verifications: number;
    pending_rental_orders: number;
    cash_collected_today_ngn: number;
    cash_transactions_today: number;
  };
};

type LookupResponse = {
  customer: {
    id: string;
    full_name: string;
    phone_number: string;
    department: string;
    level: string;
    matric_number: string;
    verification_status: string;
    account_active: boolean;
    restricted: boolean;
    deactivated: boolean;
    wallet: { balance_ngn: number; currency: string } | null;
  };
  cards: Array<{ card_id: string; status: string; last_scanned_at: string | null }>;
  rentals: Array<{ id: string; status: string; power_bank_unit_code: string; due_at: string; started_at: string }>;
  penalties: Array<{ id: string; amount_ngn: number; status: string }>;
};

type WalletCheck = {
  wallet: { id: string; balance_ngn: number; currency: string } | null;
  outstandingPenalties: number;
};

type CashPaymentRecord = {
  id: string;
  customer_id: string;
  amount_ngn: number;
  purpose: string;
  payment_channel: string;
  recorded_by_email: string;
  note: string | null;
  created_at: string;
};

async function parseJson<T>(res: Response): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (payload as { error?: string }).error || 'Request failed';
    throw new Error(message);
  }
  return payload as T;
}

export default function StaffOfficeDashboardPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);

  const [customerId, setCustomerId] = useState('');
  const [lookupResult, setLookupResult] = useState<LookupResponse | null>(null);
  const [walletCheck, setWalletCheck] = useState<WalletCheck | null>(null);

  const [scanPayload, setScanPayload] = useState('');
  const [scanChannel, setScanChannel] = useState<'pdf417' | 'qr' | 'manual'>('pdf417');
  const [scanResult, setScanResult] = useState<{
    scan: { is_valid: boolean; message: string; card_id: string | null; status: string | null };
    eligibility: {
      allowed: boolean;
      message: string;
      registration_id: string | null;
      wallet_balance_ngn: number | null;
      active_rentals: number;
      outstanding_penalties_ngn: number;
      blocked_account: boolean;
      requires_card_pin: boolean;
    } | null;
  } | null>(null);

  const [manualRegistration, setManualRegistration] = useState({
    full_name: '',
    phone_number: '',
    department: '',
    level: '',
    matric_number: '',
    hostel_address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    access_card_pin: '',
    registration_fee_ngn: 500,
  });

  const [rentalStart, setRentalStart] = useState({
    scanPayload: '',
    unitCode: '',
    rentalHours: 6,
    baseFeeNgn: 500,
    lateFeePerHourNgn: 150,
    accessCardPin: '',
    note: '',
  });

  const [rentalEnd, setRentalEnd] = useState({
    rentalId: '',
    condition: 'good' as 'good' | 'damaged' | 'lost',
    additionalFeeNgn: 0,
    note: '',
  });

  const [cashPayment, setCashPayment] = useState({
    customerId: '',
    amountNgn: 500,
    purpose: 'Office cash payment',
    note: '',
    creditWallet: true,
  });
  const [cashPayments, setCashPayments] = useState<CashPaymentRecord[]>([]);

  const [assistanceChecklist, setAssistanceChecklist] = useState({
    greeted: false,
    explained: false,
    confirmedId: false,
    repeatedSummary: false,
    confirmedNextStep: false,
  });

  const [isBusy, setIsBusy] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const outstandingPenaltyTotal = useMemo(() => {
    return lookupResult?.penalties
      ?.filter((item) => item.status === 'outstanding')
      .reduce((sum, item) => sum + Number(item.amount_ngn || 0), 0) ?? 0;
  }, [lookupResult]);

  const loadBase = async () => {
    setIsLoading(true);
    setError('');

    try {
      const [sessionRes, overviewRes, paymentsRes] = await Promise.all([
        fetch('/api/staff/session', { cache: 'no-store' }),
        fetch('/api/staff/overview', { cache: 'no-store' }),
        fetch('/api/staff/cash-payments?limit=30', { cache: 'no-store' }),
      ]);

      const sessionData = await parseJson<StaffSession>(sessionRes);
      const overviewData = await parseJson<Overview>(overviewRes);
      const paymentData = await parseJson<{ payments: CashPaymentRecord[] }>(paymentsRes);

      setSession(sessionData);
      setOverview(overviewData);
      setCashPayments(paymentData.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff dashboard');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadBase();
  }, []);

  const runAction = async (fn: () => Promise<void>, successMessage: string) => {
    setIsBusy(true);
    setError('');
    setMessage('');

    try {
      await fn();
      setMessage(successMessage);
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setIsBusy(false);
    }
  };

  const quickLookup = async () => {
    if (!customerId.trim()) {
      setError('Enter customer ID before lookup');
      return;
    }

    await runAction(async () => {
      const [lookupRes, walletRes] = await Promise.all([
        fetch(`/api/staff/lookup?customerId=${encodeURIComponent(customerId.trim())}`, { cache: 'no-store' }),
        fetch(`/api/staff/wallet?customerId=${encodeURIComponent(customerId.trim())}`, { cache: 'no-store' }),
      ]);

      const lookupData = await parseJson<LookupResponse>(lookupRes);
      const walletData = await parseJson<WalletCheck>(walletRes);

      setLookupResult(lookupData);
      setWalletCheck(walletData);
      setCashPayment((prev) => ({ ...prev, customerId: customerId.trim() }));
    }, 'Customer lookup complete');
  };

  const runCardScan = async () => {
    if (!scanPayload.trim()) {
      setError('Paste scanned payload first');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/staff/card-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payload: scanPayload.trim(),
          scanChannel,
          scannerRef: 'Office Desk Scanner',
        }),
      });

      const data = await parseJson<{
        scan: { is_valid: boolean; message: string; card_id: string | null; status: string | null };
        eligibility: {
          allowed: boolean;
          message: string;
          registration_id: string | null;
          wallet_balance_ngn: number | null;
          active_rentals: number;
          outstanding_penalties_ngn: number;
          blocked_account: boolean;
          requires_card_pin: boolean;
        } | null;
      }>(res);

      setScanResult(data);
      if (data.eligibility?.registration_id) {
        setCustomerId(data.eligibility.registration_id);
      }
    }, 'Card scan completed');
  };

  const submitManualRegistration = async () => {
    if (!/^\d{4}$/.test(manualRegistration.access_card_pin)) {
      setError('Manual registration requires a 4-digit card PIN.');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/staff/manual-registration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(manualRegistration),
      });

      const data = await parseJson<{ registration: { id: string; registration_id?: string | null } }>(res);
      const registrationId = data.registration.registration_id || data.registration.id;
      setCustomerId(registrationId);
      setManualRegistration({
        full_name: '',
        phone_number: '',
        department: '',
        level: '',
        matric_number: '',
        hostel_address: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
        access_card_pin: '',
        registration_fee_ngn: 500,
      });
    }, 'Manual registration created');
  };

  const startRental = async () => {
    if (!rentalStart.scanPayload.trim() || !rentalStart.unitCode.trim()) {
      setError('Scan payload and unit code are required to start rental');
      return;
    }
    if (!/^\d{4}$/.test(rentalStart.accessCardPin)) {
      setError('A valid 4-digit customer card PIN is required to start rental.');
      return;
    }

    await runAction(async () => {
      const res = await fetch('/api/staff/rentals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start',
          ...rentalStart,
        }),
      });

      const data = await parseJson<{ rental: { id: string; registration_id: string } }>(res);
      setRentalEnd((prev) => ({ ...prev, rentalId: data.rental.id }));
      setCustomerId(data.rental.registration_id);
    }, 'Rental timer started');
  };

  const endRental = async () => {
    if (!rentalEnd.rentalId.trim()) {
      setError('Rental ID is required for return confirmation');
      return;
    }

    await runAction(async () => {
      await parseJson(
        await fetch('/api/staff/rentals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'end',
            ...rentalEnd,
          }),
        })
      );
    }, 'Rental ended and return confirmed');
  };

  const recordCashPayment = async () => {
    if (!cashPayment.customerId.trim()) {
      setError('Customer ID is required for cash recording');
      return;
    }

    await runAction(async () => {
      await parseJson(
        await fetch('/api/staff/cash-payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cashPayment),
        })
      );
    }, 'Cash payment recorded');
  };

  const toggleAssistance = (key: keyof typeof assistanceChecklist) => {
    setAssistanceChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const assistanceProgress = Object.values(assistanceChecklist).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Staff Office Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Fast front-desk workflow for scanning, lookup, registration, rentals, wallet checks, cash records, and return confirmation.
        </p>
        <div className="text-xs text-muted-foreground">
          Staff: <span className="font-medium text-foreground">{session?.staff.email || 'loading...'}</span>{' '}
          <Badge variant="secondary" className="ml-1">{session?.staff.role || '...'}</Badge>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : null}
      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Cash Today</p>
            <p className="text-2xl font-bold">₦{overview?.metrics.cash_collected_today_ngn ?? 0}</p>
            <p className="text-xs text-muted-foreground">{overview?.metrics.cash_transactions_today ?? 0} transaction(s)</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Active / Overdue Rentals</p>
            <p className="text-2xl font-bold">{overview?.metrics.active_rentals ?? 0} / {overview?.metrics.overdue_rentals ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Pending Verifications</p>
            <p className="text-2xl font-bold">{overview?.metrics.pending_verifications ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground">Pending Rental Orders</p>
            <p className="text-2xl font-bold">{overview?.metrics.pending_rental_orders ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Quick Customer Lookup + Wallet Check</CardTitle>
          <CardDescription>Use customer ID to fetch profile, card, rental, penalty and wallet state.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-4">
            <Input
              placeholder="Customer ID"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            />
            <Button type="button" className="h-10" onClick={() => void quickLookup()} disabled={isBusy || isLoading}>
              Lookup Customer
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={() => void loadBase()} disabled={isBusy || isLoading}>
              Refresh
            </Button>
          </div>

          {lookupResult ? (
            <div className="rounded-lg border p-3 text-sm space-y-2">
              <p className="font-semibold">{lookupResult.customer.full_name}</p>
              <p className="text-muted-foreground">
                {lookupResult.customer.matric_number} · {lookupResult.customer.department} · Level {lookupResult.customer.level}
              </p>
              <p className="text-muted-foreground">
                Wallet: ₦{walletCheck?.wallet?.balance_ngn ?? 0} · Penalties: ₦{walletCheck?.outstandingPenalties ?? outstandingPenaltyTotal}
              </p>
              <p className="text-muted-foreground">
                Cards: {lookupResult.cards.length} · Rentals: {lookupResult.rentals.length} · Status: {formatVerificationStatus(lookupResult.customer.verification_status)}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Tabs defaultValue="scan" className="space-y-4">
        <TabsList className="w-full overflow-x-auto justify-start">
          <TabsTrigger value="scan">Scan Card</TabsTrigger>
          <TabsTrigger value="register">Manual Registration</TabsTrigger>
          <TabsTrigger value="rental">Rental Start/End</TabsTrigger>
          <TabsTrigger value="cash">Cash + Wallet</TabsTrigger>
          <TabsTrigger value="assist">Assistance Flow</TabsTrigger>
        </TabsList>

        <TabsContent value="scan" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Scan Access Card</CardTitle>
              <CardDescription>Supports PDF417, QR, or manual pasted payload.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-3">
                <Textarea
                  placeholder="Paste scanned payload"
                  value={scanPayload}
                  onChange={(e) => setScanPayload(e.target.value)}
                />
                <select
                  value={scanChannel}
                  onChange={(e) => setScanChannel(e.target.value as 'pdf417' | 'qr' | 'manual')}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="pdf417">PDF417</option>
                  <option value="qr">QR Code</option>
                  <option value="manual">Manual Input</option>
                </select>
                <Button type="button" className="h-10" onClick={() => void runCardScan()} disabled={isBusy}>
                  Validate Scan
                </Button>
              </div>

              {scanResult ? (
                <div className="rounded-lg border p-3 text-sm space-y-1">
                  <p className="font-medium">{scanResult.scan.is_valid ? 'Card Valid' : 'Card Invalid'}</p>
                  <p className="text-muted-foreground">{scanResult.scan.message}</p>
                  <p className="text-muted-foreground">Card ID: {scanResult.scan.card_id || 'n/a'} · Status: {scanResult.scan.status || 'n/a'}</p>
                  {scanResult.eligibility ? (
                    <p className="text-muted-foreground">
                      Rental Eligibility: {scanResult.eligibility.allowed ? 'Allowed' : 'Not allowed'} · Wallet ₦{scanResult.eligibility.wallet_balance_ngn ?? 0} · Active rentals {scanResult.eligibility.active_rentals} · PIN required: {scanResult.eligibility.requires_card_pin ? 'yes' : 'no'}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="register" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Manual Student Registration</CardTitle>
              <CardDescription>Create student profile for walk-in customers, collect one-time ₦500 fee, and issue Registration ID for card activation.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Input placeholder="Full name" value={manualRegistration.full_name} onChange={(e) => setManualRegistration((prev) => ({ ...prev, full_name: e.target.value }))} />
                <Input placeholder="Phone number" value={manualRegistration.phone_number} onChange={(e) => setManualRegistration((prev) => ({ ...prev, phone_number: e.target.value }))} />
                <Input placeholder="Department" value={manualRegistration.department} onChange={(e) => setManualRegistration((prev) => ({ ...prev, department: e.target.value }))} />
                <Input placeholder="Level" value={manualRegistration.level} onChange={(e) => setManualRegistration((prev) => ({ ...prev, level: e.target.value }))} />
                <Input placeholder="Matric number" value={manualRegistration.matric_number} onChange={(e) => setManualRegistration((prev) => ({ ...prev, matric_number: e.target.value }))} />
                <Input placeholder="Hostel/address" value={manualRegistration.hostel_address} onChange={(e) => setManualRegistration((prev) => ({ ...prev, hostel_address: e.target.value }))} />
                <Input placeholder="Emergency contact name" value={manualRegistration.emergency_contact_name} onChange={(e) => setManualRegistration((prev) => ({ ...prev, emergency_contact_name: e.target.value }))} />
                <Input placeholder="Emergency contact phone" value={manualRegistration.emergency_contact_phone} onChange={(e) => setManualRegistration((prev) => ({ ...prev, emergency_contact_phone: e.target.value }))} />
                <Input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  placeholder="Set customer 4-digit card PIN"
                  value={manualRegistration.access_card_pin}
                  onChange={(e) => setManualRegistration((prev) => ({ ...prev, access_card_pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                />
                <Input type="number" placeholder="Registration fee (NGN)" value={manualRegistration.registration_fee_ngn} readOnly />
              </div>
              <Button type="button" className="h-10" onClick={() => void submitManualRegistration()} disabled={isBusy}>
                Submit Registration
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="rental" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Rental Start</CardTitle>
              <CardDescription>Card can scan successfully, but a 4-digit PIN is still required before rental starts.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Textarea placeholder="Scan payload" value={rentalStart.scanPayload} onChange={(e) => setRentalStart((prev) => ({ ...prev, scanPayload: e.target.value }))} />
                <Input placeholder="Power bank unit code" value={rentalStart.unitCode} onChange={(e) => setRentalStart((prev) => ({ ...prev, unitCode: e.target.value }))} />
                <Input type="number" placeholder="Rental hours" value={rentalStart.rentalHours} onChange={(e) => setRentalStart((prev) => ({ ...prev, rentalHours: Number(e.target.value) || 1 }))} />
                <Input type="number" placeholder="Base fee" value={rentalStart.baseFeeNgn} onChange={(e) => setRentalStart((prev) => ({ ...prev, baseFeeNgn: Number(e.target.value) || 0 }))} />
                <Input type="number" placeholder="Late fee per hour" value={rentalStart.lateFeePerHourNgn} onChange={(e) => setRentalStart((prev) => ({ ...prev, lateFeePerHourNgn: Number(e.target.value) || 0 }))} />
                <Input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  placeholder="Customer 4-digit card PIN"
                  value={rentalStart.accessCardPin}
                  onChange={(e) => setRentalStart((prev) => ({ ...prev, accessCardPin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                />
                <Input placeholder="Note" value={rentalStart.note} onChange={(e) => setRentalStart((prev) => ({ ...prev, note: e.target.value }))} />
              </div>
              <Button type="button" className="h-10" onClick={() => void startRental()} disabled={isBusy}>Start Rental</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Rental End + Return Confirmation</CardTitle>
              <CardDescription>Confirm return, condition, and any additional fee.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Input placeholder="Rental ID" value={rentalEnd.rentalId} onChange={(e) => setRentalEnd((prev) => ({ ...prev, rentalId: e.target.value }))} />
                <select
                  value={rentalEnd.condition}
                  onChange={(e) => setRentalEnd((prev) => ({ ...prev, condition: e.target.value as 'good' | 'damaged' | 'lost' }))}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="good">Good</option>
                  <option value="damaged">Damaged</option>
                  <option value="lost">Lost</option>
                </select>
                <Input type="number" placeholder="Additional fee (NGN)" value={rentalEnd.additionalFeeNgn} onChange={(e) => setRentalEnd((prev) => ({ ...prev, additionalFeeNgn: Number(e.target.value) || 0 }))} />
                <Input placeholder="Return note" value={rentalEnd.note} onChange={(e) => setRentalEnd((prev) => ({ ...prev, note: e.target.value }))} />
              </div>
              <Button type="button" className="h-10" onClick={() => void endRental()} disabled={isBusy}>Confirm Return</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cash" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Wallet Balance Check</CardTitle>
              <CardDescription>Enter customer ID and run lookup to view wallet instantly.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Current wallet for loaded customer: <span className="font-semibold text-foreground">₦{walletCheck?.wallet?.balance_ngn ?? 0}</span>{' '}
                · Outstanding penalties: <span className="font-semibold text-foreground">₦{walletCheck?.outstandingPenalties ?? 0}</span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Cash Payment Recording</CardTitle>
              <CardDescription>Record cash transaction and optionally credit wallet immediately.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 md:grid-cols-2">
                <Input placeholder="Customer ID" value={cashPayment.customerId} onChange={(e) => setCashPayment((prev) => ({ ...prev, customerId: e.target.value }))} />
                <Input type="number" placeholder="Amount (NGN)" value={cashPayment.amountNgn} onChange={(e) => setCashPayment((prev) => ({ ...prev, amountNgn: Number(e.target.value) || 0 }))} />
                <Input placeholder="Purpose" value={cashPayment.purpose} onChange={(e) => setCashPayment((prev) => ({ ...prev, purpose: e.target.value }))} />
                <Input placeholder="Note" value={cashPayment.note} onChange={(e) => setCashPayment((prev) => ({ ...prev, note: e.target.value }))} />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={cashPayment.creditWallet} onChange={(e) => setCashPayment((prev) => ({ ...prev, creditWallet: e.target.checked }))} />
                Credit customer wallet with this cash payment
              </label>

              <Button type="button" className="h-10" onClick={() => void recordCashPayment()} disabled={isBusy}>Record Cash Payment</Button>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {cashPayments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No cash records yet.</p>
                ) : (
                  cashPayments.map((item) => (
                    <div key={item.id} className="rounded-lg border p-3 text-sm">
                      <p className="font-medium">{item.customer_id} · ₦{item.amount_ngn}</p>
                      <p className="text-muted-foreground">{item.purpose}</p>
                      <p className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()} · {item.recorded_by_email}</p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assist" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Uneducated Customer Assistance Flow</CardTitle>
              <CardDescription>Use this simple checklist during in-person assistance.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Progress: <span className="font-semibold text-foreground">{assistanceProgress}/5</span>
              </p>

              <div className="space-y-2">
                <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={assistanceChecklist.greeted} onChange={() => toggleAssistance('greeted')} />
                  1. Greet and calm customer: "You are safe, we will help you now."
                </label>
                <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={assistanceChecklist.explained} onChange={() => toggleAssistance('explained')} />
                  2. Explain in simple words: registration, card scan, rent, return.
                </label>
                <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={assistanceChecklist.confirmedId} onChange={() => toggleAssistance('confirmedId')} />
                  3. Confirm identity using customer ID or phone number.
                </label>
                <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={assistanceChecklist.repeatedSummary} onChange={() => toggleAssistance('repeatedSummary')} />
                  4. Repeat what you did: "I have scanned your card and confirmed your account."
                </label>
                <label className="flex items-center gap-2 rounded-lg border p-3 text-sm">
                  <input type="checkbox" checked={assistanceChecklist.confirmedNextStep} onChange={() => toggleAssistance('confirmedNextStep')} />
                  5. Confirm next step: pickup, return time, payment balance, or account update.
                </label>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
