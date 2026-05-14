'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatVerificationStatus } from '@/lib/registration-status';
import {
  checkRentalEligibility,
  getRentalHistory,
  getRentalNotifications,
  getRentalPenaltyHistory,
  getRentalPenalties,
  markRentalNotificationRead,
  reportRentalIncident,
  returnPowerBankRental,
  startPowerBankRental,
  type PenaltyStatus,
  type PowerBankRental,
  type RentalEligibility,
  type RentalNotification,
  type RentalPenaltyEvent,
  type RentalPenalty,
  type ReturnCondition,
  type ScanChannel,
} from '@/lib/power-bank-rental-api';

export default function PowerBankRentalsPage() {
  const [scanPayload, setScanPayload] = useState('');
  const [scannerRef, setScannerRef] = useState('Library Kiosk');
  const [scanChannel, setScanChannel] = useState<ScanChannel>('pdf417');

  const [eligibility, setEligibility] = useState<RentalEligibility | null>(null);

  const [unitCode, setUnitCode] = useState('');
  const [accessCardPin, setAccessCardPin] = useState('');
  const [rentalHours, setRentalHours] = useState(6);
  const [baseFeeNgn, setBaseFeeNgn] = useState(500);
  const [lateFeeNgn, setLateFeeNgn] = useState(150);
  const [startNote, setStartNote] = useState('');

  const [rentalId, setRentalId] = useState('');
  const [returnCondition, setReturnCondition] = useState<ReturnCondition>('good');
  const [additionalFeeNgn, setAdditionalFeeNgn] = useState(0);
  const [returnNote, setReturnNote] = useState('');
  const [confirmedBy, setConfirmedBy] = useState('Operations Desk');

  const [incidentRentalId, setIncidentRentalId] = useState('');
  const [incidentType, setIncidentType] = useState<'damaged' | 'lost' | 'other'>('other');
  const [incidentNote, setIncidentNote] = useState('');

  const [registrationId, setRegistrationId] = useState('');
  const [penaltyStatusFilter, setPenaltyStatusFilter] = useState<PenaltyStatus | ''>('');

  const [history, setHistory] = useState<PowerBankRental[]>([]);
  const [penalties, setPenalties] = useState<RentalPenalty[]>([]);
  const [penaltyHistory, setPenaltyHistory] = useState<RentalPenaltyEvent[]>([]);
  const [notifications, setNotifications] = useState<RentalNotification[]>([]);

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const runEligibilityCheck = async () => {
    if (!scanPayload.trim()) {
      setError('Scan payload is required.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const result = await checkRentalEligibility({
        scanPayload: scanPayload.trim(),
        scannerRef: scannerRef.trim() || undefined,
        scanChannel,
      });
      setEligibility(result);
      if (result.registration_id) {
        setRegistrationId(result.registration_id);
      }
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eligibility check failed');
    } finally {
      setIsBusy(false);
    }
  };

  const loadRentalRecords = async (targetRegistrationId: string, statusFilter?: PenaltyStatus) => {
    const [historyRows, penaltyRows, penaltyHistoryRows, notificationRows] = await Promise.all([
      getRentalHistory(targetRegistrationId),
      getRentalPenalties(targetRegistrationId, statusFilter),
      getRentalPenaltyHistory(targetRegistrationId, 200),
      getRentalNotifications(targetRegistrationId, { limit: 200 }),
    ]);

    setHistory(historyRows);
    setPenalties(penaltyRows);
    setPenaltyHistory(penaltyHistoryRows);
    setNotifications(notificationRows);
  };

  const startRental = async () => {
    if (!scanPayload.trim() || !unitCode.trim()) {
      setError('Scan payload and unit code are required.');
      return;
    }
    if (!/^\d{4}$/.test(accessCardPin)) {
      setError('Enter a valid 4-digit card PIN before starting rental.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const rental = await startPowerBankRental({
        scanPayload: scanPayload.trim(),
        accessCardPin,
        powerBankUnitCode: unitCode.trim(),
        rentalHours,
        baseFeeNgn,
        lateFeePerHourNgn: lateFeeNgn,
        scannerRef: scannerRef.trim() || undefined,
        scanChannel,
        note: startNote.trim() || undefined,
      });

      setRentalId(rental.id);
      setIncidentRentalId(rental.id);
      setMessage(`Rental started. Rental ID: ${rental.id}. Due at ${new Date(rental.due_at).toLocaleString()}`);

      if (registrationId) {
        await loadRentalRecords(registrationId, penaltyStatusFilter || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start rental');
    } finally {
      setIsBusy(false);
    }
  };

  const confirmReturn = async () => {
    if (!rentalId.trim()) {
      setError('Rental ID is required for return confirmation.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const rental = await returnPowerBankRental({
        rentalId: rentalId.trim(),
        condition: returnCondition,
        note: returnNote.trim() || undefined,
        additionalFeeNgn,
        confirmedBy: confirmedBy.trim() || undefined,
      });

      setMessage(
        `Return confirmed. Status: ${rental.status}. Late fee: ₦${rental.late_fee_deducted_ngn}. Total deducted: ₦${rental.total_deducted_ngn}.`
      );

      if (registrationId) {
        await loadRentalRecords(registrationId, penaltyStatusFilter || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return confirmation failed');
    } finally {
      setIsBusy(false);
    }
  };

  const reportIncident = async () => {
    if (!incidentRentalId.trim() || !incidentNote.trim()) {
      setError('Incident rental ID and note are required.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await reportRentalIncident({
        rentalId: incidentRentalId.trim(),
        incidentType,
        reportNote: incidentNote.trim(),
        reportedBy: confirmedBy.trim() || undefined,
      });
      setMessage('Incident report recorded.');

      if (registrationId) {
        await loadRentalRecords(registrationId, penaltyStatusFilter || undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incident reporting failed');
    } finally {
      setIsBusy(false);
    }
  };

  const loadHistoryAndPenalties = async () => {
    if (!registrationId.trim()) {
      setError('Registration ID is required.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await loadRentalRecords(registrationId.trim(), penaltyStatusFilter || undefined);
      setMessage('Rental history and penalties loaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rental records');
    } finally {
      setIsBusy(false);
    }
  };

  const markNotificationRead = async (notificationId: string) => {
    if (!registrationId.trim()) {
      return;
    }

    setError('');
    setIsBusy(true);
    try {
      await markRentalNotificationRead(notificationId);
      await loadRentalRecords(registrationId.trim(), penaltyStatusFilter || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notification as read');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Power Bank Rental Management</h1>
        <p className="text-sm text-muted-foreground">
          Scan access card before rental, validate account constraints, start timer-based rental, confirm returns, track overdue and penalties, and review rental history.
        </p>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : null}
      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>1. Access Card Scan + Eligibility</CardTitle>
          <CardDescription>
            Validates verification status, wallet balance, active rentals, penalties, and blocked account state.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            placeholder="Scanned payload (PDF417 or QR)"
            value={scanPayload}
            onChange={(e) => setScanPayload(e.target.value)}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Input placeholder="Scanner reference" value={scannerRef} onChange={(e) => setScannerRef(e.target.value)} />
            <select
              value={scanChannel}
              onChange={(e) => setScanChannel(e.target.value as ScanChannel)}
              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="pdf417">pdf417</option>
              <option value="qr">qr</option>
              <option value="manual">manual</option>
            </select>
          </div>
          <Button type="button" onClick={runEligibilityCheck} disabled={isBusy}>Run Eligibility Check</Button>

          {eligibility ? (
            <div className="rounded-lg border p-3 text-sm">
              <div className="mb-2 flex flex-wrap gap-2">
                <Badge>{eligibility.allowed ? 'allowed' : 'blocked'}</Badge>
                <Badge variant="outline">verification: {formatVerificationStatus(eligibility.verification_status)}</Badge>
                <Badge variant="outline">wallet: ₦{eligibility.wallet_balance_ngn ?? 0}</Badge>
              </div>
              <p>{eligibility.message}</p>
              <p className="mt-1 text-muted-foreground">
                Active rentals: {eligibility.active_rentals} · Penalties: ₦{eligibility.outstanding_penalties_ngn} · Blocked: {eligibility.blocked_account ? 'yes' : 'no'}
              </p>
              <p className="mt-1 text-muted-foreground">
                PIN required after scan: {eligibility.requires_card_pin ? 'yes' : 'no'}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>2. Start Rental Timer</CardTitle>
            <CardDescription>Starts rental countdown and updates inventory from available to rented after successful card PIN verification.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Power bank unit code" value={unitCode} onChange={(e) => setUnitCode(e.target.value)} />
            <Input
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              placeholder="4-digit card PIN"
              value={accessCardPin}
              onChange={(e) => setAccessCardPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <Input type="number" min={1} max={168} value={rentalHours} onChange={(e) => setRentalHours(Number(e.target.value) || 1)} placeholder="Rental hours" />
              <Input type="number" min={0} value={baseFeeNgn} onChange={(e) => setBaseFeeNgn(Number(e.target.value) || 0)} placeholder="Base fee" />
              <Input type="number" min={0} value={lateFeeNgn} onChange={(e) => setLateFeeNgn(Number(e.target.value) || 0)} placeholder="Late fee/hour" />
            </div>
            <Textarea placeholder="Start note (optional)" value={startNote} onChange={(e) => setStartNote(e.target.value)} />
            <Button type="button" onClick={startRental} disabled={isBusy}>Start Rental</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Return Confirmation + Late Fee</CardTitle>
            <CardDescription>Confirms return, tracks overdue, and applies late fee deductions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Rental ID" value={rentalId} onChange={(e) => setRentalId(e.target.value)} />
            <select
              value={returnCondition}
              onChange={(e) => setReturnCondition(e.target.value as ReturnCondition)}
              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="good">good</option>
              <option value="damaged">damaged</option>
              <option value="lost">lost</option>
            </select>
            <Input type="number" min={0} value={additionalFeeNgn} onChange={(e) => setAdditionalFeeNgn(Number(e.target.value) || 0)} placeholder="Additional fee" />
            <Input placeholder="Confirmed by" value={confirmedBy} onChange={(e) => setConfirmedBy(e.target.value)} />
            <Textarea placeholder="Return note" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} />
            <Button type="button" onClick={confirmReturn} disabled={isBusy}>Confirm Return</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>4. Damaged/Lost Reporting</CardTitle>
            <CardDescription>Logs damaged/lost incident reports for rental records.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Rental ID" value={incidentRentalId} onChange={(e) => setIncidentRentalId(e.target.value)} />
            <select
              value={incidentType}
              onChange={(e) => setIncidentType(e.target.value as 'damaged' | 'lost' | 'other')}
              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="damaged">damaged</option>
              <option value="lost">lost</option>
              <option value="other">other</option>
            </select>
            <Textarea placeholder="Incident details" value={incidentNote} onChange={(e) => setIncidentNote(e.target.value)} />
            <Button type="button" onClick={reportIncident} disabled={isBusy}>Report Incident</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>5. Rental History + Penalties + Notifications</CardTitle>
            <CardDescription>
              View countdown status, penalties, penalty history, and automated due/overdue notifications.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Registration ID" value={registrationId} onChange={(e) => setRegistrationId(e.target.value)} />
            <select
              value={penaltyStatusFilter}
              onChange={(e) => setPenaltyStatusFilter(e.target.value as PenaltyStatus | '')}
              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="">all penalties</option>
              <option value="outstanding">outstanding</option>
              <option value="cleared">cleared</option>
            </select>
            <Button type="button" onClick={loadHistoryAndPenalties} disabled={isBusy}>Load Records</Button>

            <div className="space-y-2">
              <p className="text-sm font-medium">Recent rentals</p>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rental history loaded.</p>
              ) : (
                history.slice(0, 8).map((item) => (
                  <div key={item.id} className="rounded-md border p-2 text-xs">
                    <p className="font-medium">{item.id}</p>
                    <p>
                      unit: {item.power_bank_unit_code} · status: {item.status} · overdue: {item.overdue_minutes} min
                    </p>
                    <p className="text-muted-foreground">
                      countdown: {item.countdown_seconds >= 0
                        ? `${Math.floor(item.countdown_seconds / 60)} min left`
                        : `${Math.abs(Math.floor(item.countdown_seconds / 60))} min past due`}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Penalties</p>
              {penalties.length === 0 ? (
                <p className="text-sm text-muted-foreground">No penalties loaded.</p>
              ) : (
                penalties.slice(0, 8).map((item) => (
                  <div key={item.id} className="rounded-md border p-2 text-xs">
                    <p className="font-medium">₦{item.amount_ngn} · {item.status}</p>
                    <p>{item.reason}</p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Penalty history events</p>
              {penaltyHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">No penalty history loaded.</p>
              ) : (
                penaltyHistory.slice(0, 8).map((item) => (
                  <div key={item.id} className="rounded-md border p-2 text-xs">
                    <p className="font-medium">{item.event_type} · ₦{item.amount_ngn}</p>
                    <p>{item.note}</p>
                    <p className="text-muted-foreground">{new Date(item.created_at).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Notifications</p>
              {notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">No notifications loaded.</p>
              ) : (
                notifications.slice(0, 8).map((item) => (
                  <div key={item.id} className="rounded-md border p-2 text-xs">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="font-medium">{item.title}</p>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{item.category}</Badge>
                        {!item.is_read ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void markNotificationRead(item.id)}
                            disabled={isBusy}
                          >
                            Mark read
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <p>{item.message}</p>
                    <p className="text-muted-foreground">{new Date(item.created_at).toLocaleString()}</p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
