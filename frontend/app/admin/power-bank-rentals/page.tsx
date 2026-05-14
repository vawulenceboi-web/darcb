'use client';

import { useEffect, useState } from 'react';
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
import {
  adminCreatePowerBankUnit,
  adminGetRentalDashboard,
  adminListAllRentals,
  adminListPowerBankUnits,
  adminRunRentalAutomation,
  adminUpdatePowerBankUnitStatus,
  type PowerBankRental,
  type RentalAutomationRun,
  type PowerBankUnit,
  type PowerBankUnitStatus,
  type RentalDashboard,
  type RentalStatus,
} from '@/lib/power-bank-rental-api';

const unitStatuses: PowerBankUnitStatus[] = ['available', 'rented', 'damaged', 'lost', 'maintenance'];

export default function PowerBankRentalAdminPage() {
  const [token, setToken] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [dashboard, setDashboard] = useState<RentalDashboard | null>(null);
  const [lastAutomationRun, setLastAutomationRun] = useState<RentalAutomationRun | null>(null);
  const [units, setUnits] = useState<PowerBankUnit[]>([]);
  const [rentals, setRentals] = useState<PowerBankRental[]>([]);

  const [unitCode, setUnitCode] = useState('');
  const [modelName, setModelName] = useState('Darcbugs PB-10000');
  const [capacityMah, setCapacityMah] = useState(10000);
  const [batteryHealth, setBatteryHealth] = useState(100);
  const [unitNotes, setUnitNotes] = useState('');

  const [rentalStatusFilter, setRentalStatusFilter] = useState<RentalStatus | ''>('');
  const [rentalRegistrationFilter, setRentalRegistrationFilter] = useState('');

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const loadDashboard = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    try {
      const data = await adminGetRentalDashboard(token.trim());
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    }
  };

  const loadInventory = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    try {
      const data = await adminListPowerBankUnits({ token: token.trim() });
      setUnits(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    }
  };

  const loadRentals = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    try {
      const data = await adminListAllRentals({
        token: token.trim(),
        registrationId: rentalRegistrationFilter.trim() || undefined,
        statusFilter: rentalStatusFilter || undefined,
        limit: 300,
      });
      setRentals(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rentals');
    }
  };

  const refreshAll = async () => {
    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await Promise.all([loadDashboard(), loadInventory(), loadRentals()]);
      setMessage('Dashboard, inventory, and rental streams updated.');
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    if (!autoRefresh || !token.trim()) {
      return;
    }

    const timer = setInterval(() => {
      void Promise.all([loadDashboard(), loadInventory(), loadRentals()]);
    }, 15000);

    return () => clearInterval(timer);
  }, [autoRefresh, token, rentalRegistrationFilter, rentalStatusFilter]);

  const createUnit = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    if (!unitCode.trim()) {
      setError('Unit code is required');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await adminCreatePowerBankUnit({
        token: token.trim(),
        unitCode: unitCode.trim(),
        modelName: modelName.trim(),
        capacityMah,
        batteryHealthPercent: batteryHealth,
        status: 'available',
        notes: unitNotes.trim() || undefined,
      });
      setUnitCode('');
      setUnitNotes('');
      setMessage('Power bank inventory unit added.');
      await loadInventory();
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create inventory unit');
    } finally {
      setIsBusy(false);
    }
  };

  const updateUnitStatus = async (targetUnitCode: string, status: PowerBankUnitStatus) => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await adminUpdatePowerBankUnitStatus({
        token: token.trim(),
        unitCode: targetUnitCode,
        status,
        notes: `Status set to ${status} from realtime dashboard`,
      });
      setMessage(`Unit ${targetUnitCode} updated to ${status}.`);
      await Promise.all([loadInventory(), loadDashboard()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update inventory unit');
    } finally {
      setIsBusy(false);
    }
  };

  const runAutomationNow = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);
    try {
      const result = await adminRunRentalAutomation(token.trim());
      setLastAutomationRun(result);
      setMessage('Automation cycle executed successfully.');
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run automation cycle');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Realtime Rental Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Tracks active/overdue rentals, penalties, and inventory state with operational controls.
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
          <CardTitle>Admin Session</CardTitle>
          <CardDescription>Token-protected control plane for rental and inventory operations.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="Admin token" value={token} onChange={(e) => setToken(e.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            Auto refresh every 15 seconds
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={refreshAll} disabled={isBusy}>Refresh Now</Button>
            <Button type="button" variant="outline" onClick={runAutomationNow} disabled={isBusy}>
              Run Automation Cycle
            </Button>
          </div>
          {lastAutomationRun ? (
            <div className="rounded-lg border p-3 text-xs">
              <p className="font-medium">Last automation run</p>
              <p>Processed rentals: {lastAutomationRun.processed_rentals}</p>
              <p>Reminders sent: {lastAutomationRun.reminders_sent}</p>
              <p>Overdue marked: {lastAutomationRun.overdue_marked}</p>
              <p>Late-fee charges: ₦{lastAutomationRun.late_fee_charges}</p>
              <p>Penalties updated: {lastAutomationRun.penalties_updated}</p>
              <p>Restrictions applied: {lastAutomationRun.restrictions_applied}</p>
              <p>Lost escalations: {lastAutomationRun.lost_escalations}</p>
              <p>Notifications: {lastAutomationRun.notifications_created}</p>
              <p>Timestamp: {new Date(lastAutomationRun.timestamp).toLocaleString()}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Active Rentals</p>
            <p className="text-2xl font-bold">{dashboard?.active_rentals ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Overdue</p>
            <p className="text-2xl font-bold">{dashboard?.overdue_rentals ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Outstanding Penalties</p>
            <p className="text-2xl font-bold">₦{dashboard?.outstanding_penalties_ngn ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Inventory Available</p>
            <p className="text-2xl font-bold">{dashboard?.inventory_available ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Inventory Rented</p>
            <p className="text-2xl font-bold">{dashboard?.inventory_rented ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Inventory Tracking</CardTitle>
            <CardDescription>Add units and update damaged/lost/maintenance state.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Input placeholder="Unit code" value={unitCode} onChange={(e) => setUnitCode(e.target.value)} />
              <Input placeholder="Model name" value={modelName} onChange={(e) => setModelName(e.target.value)} />
              <Input type="number" min={1000} value={capacityMah} onChange={(e) => setCapacityMah(Number(e.target.value) || 1000)} placeholder="Capacity mAh" />
              <Input type="number" min={0} max={100} value={batteryHealth} onChange={(e) => setBatteryHealth(Number(e.target.value) || 0)} placeholder="Battery health %" />
            </div>
            <Input placeholder="Notes" value={unitNotes} onChange={(e) => setUnitNotes(e.target.value)} />
            <Button type="button" onClick={createUnit} disabled={isBusy}>Add Power Bank Unit</Button>

            <div className="space-y-2 pt-2">
              {units.length === 0 ? (
                <p className="text-sm text-muted-foreground">No units loaded.</p>
              ) : (
                units.map((unit) => (
                  <div key={unit.id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{unit.unit_code}</p>
                        <p className="text-xs text-muted-foreground">{unit.model_name} · {unit.capacity_mah}mAh · health {unit.battery_health_percent}%</p>
                      </div>
                      <Badge>{unit.status}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {unitStatuses.map((statusItem) => (
                        <Button key={statusItem} size="sm" variant="outline" type="button" onClick={() => updateUnitStatus(unit.unit_code, statusItem)} disabled={isBusy}>
                          {statusItem}
                        </Button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rental Stream</CardTitle>
            <CardDescription>Realtime timeline including overdue and damaged/lost outcomes.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                placeholder="Filter by registration ID"
                value={rentalRegistrationFilter}
                onChange={(e) => setRentalRegistrationFilter(e.target.value)}
              />
              <select
                value={rentalStatusFilter}
                onChange={(e) => setRentalStatusFilter(e.target.value as RentalStatus | '')}
                className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
              >
                <option value="">all statuses</option>
                <option value="active">active</option>
                <option value="overdue">overdue</option>
                <option value="returned">returned</option>
                <option value="damaged">damaged</option>
                <option value="lost">lost</option>
              </select>
            </div>
            <Button type="button" variant="outline" onClick={loadRentals} disabled={isBusy}>Refresh Rental Stream</Button>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {rentals.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rentals loaded.</p>
              ) : (
                rentals.map((rental) => (
                  <div key={rental.id} className="rounded-lg border p-3 text-xs">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <Badge>{rental.status}</Badge>
                      <Badge variant="outline">unit: {rental.power_bank_unit_code}</Badge>
                      {rental.is_overdue ? <Badge variant="destructive">overdue {rental.overdue_minutes}m</Badge> : null}
                    </div>
                    <p>ID: {rental.id}</p>
                    <p>Registration: {rental.registration_id}</p>
                    <p>Started: {new Date(rental.started_at).toLocaleString()}</p>
                    <p>Due: {new Date(rental.due_at).toLocaleString()}</p>
                    <p>
                      Countdown: {rental.countdown_seconds >= 0
                        ? `${Math.floor(rental.countdown_seconds / 60)} min left`
                        : `${Math.abs(Math.floor(rental.countdown_seconds / 60))} min overdue`}
                    </p>
                    <p>Late fee deducted: ₦{rental.late_fee_deducted_ngn}</p>
                    <p>Total deducted: ₦{rental.total_deducted_ngn}</p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Rental Events</CardTitle>
          <CardDescription>Top 15 entries used by the realtime dashboard endpoint.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {dashboard?.recent_rentals?.length ? (
            dashboard.recent_rentals.map((item) => (
              <div key={item.id} className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{item.status}</Badge>
                  <Badge variant="outline">{item.power_bank_unit_code}</Badge>
                  <span className="text-muted-foreground">{new Date(item.started_at).toLocaleString()}</span>
                </div>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No recent rental events.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
