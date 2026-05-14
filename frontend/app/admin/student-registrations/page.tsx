'use client';

import { useMemo, useState } from 'react';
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
import {
  adminApproveRegistration,
  adminListRegistrations,
  adminListRestrictionRequests,
  adminRejectRegistration,
  adminResolveRestrictionRequest,
  adminUpdateRegistrationState,
  type RestrictionRequest,
  type RestrictionRequestStatus,
  type StudentRegistration,
  type VerificationStatus,
} from '@/lib/student-registration-api';
import { formatVerificationStatus } from '@/lib/registration-status';

const statusFilters: VerificationStatus[] = [
  'profile_submitted',
  'selfie_uploaded',
  'liveness_verified',
  'payment_pending',
  'pending_admin_approval',
  'approved',
  'rejected',
  'restricted',
  'deactivated',
];

export default function AdminStudentRegistrationsPage() {
  const [token, setToken] = useState('');
  const [reviewedBy, setReviewedBy] = useState('Campus Admin');
  const [note, setNote] = useState('');
  const [filterStatus, setFilterStatus] = useState<VerificationStatus | ''>('');
  const [restrictionFilter, setRestrictionFilter] = useState<RestrictionRequestStatus | ''>('pending');

  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  const [restrictionRequests, setRestrictionRequests] = useState<RestrictionRequest[]>([]);

  const [isLoadingRegistrations, setIsLoadingRegistrations] = useState(false);
  const [isLoadingRestrictions, setIsLoadingRestrictions] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const readyForApproval = useMemo(
    () => registrations.filter((item) => item.verification_status === 'pending_admin_approval').length,
    [registrations]
  );

  const loadRegistrations = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    setError('');
    setMessage('');
    setIsLoadingRegistrations(true);

    try {
      const items = await adminListRegistrations({
        token: token.trim(),
        status: filterStatus || undefined,
      });
      setRegistrations(items);
      setMessage('Registrations loaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load registrations');
    } finally {
      setIsLoadingRegistrations(false);
    }
  };

  const loadRestrictionRequests = async () => {
    if (!token.trim()) {
      setError('Admin token is required');
      return;
    }

    setError('');
    setMessage('');
    setIsLoadingRestrictions(true);

    try {
      const items = await adminListRestrictionRequests({
        token: token.trim(),
        status: restrictionFilter || undefined,
      });
      setRestrictionRequests(items);
      setMessage('Restriction requests loaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load restriction requests');
    } finally {
      setIsLoadingRestrictions(false);
    }
  };

  const approve = async (registrationId: string) => {
    setError('');
    setMessage('');

    try {
      await adminApproveRegistration({
        token: token.trim(),
        registrationId,
        reviewedBy: reviewedBy.trim() || 'Campus Admin',
        note: note.trim() || undefined,
      });
      await loadRegistrations();
      setMessage('Registration approved. Wallet was created if missing.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const reject = async (registrationId: string) => {
    setError('');
    setMessage('');

    try {
      await adminRejectRegistration({
        token: token.trim(),
        registrationId,
        reviewedBy: reviewedBy.trim() || 'Campus Admin',
        note: note.trim() || undefined,
      });
      await loadRegistrations();
      setMessage('Registration rejected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed');
    }
  };

  const setState = async (
    registrationId: string,
    state: 'active' | 'restricted' | 'deactivated'
  ) => {
    setError('');
    setMessage('');

    try {
      await adminUpdateRegistrationState({
        token: token.trim(),
        registrationId,
        state,
        reviewedBy: reviewedBy.trim() || 'Campus Admin',
        note: note.trim() || undefined,
      });
      await loadRegistrations();
      setMessage(`Account state updated to ${state}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'State update failed');
    }
  };

  const resolveRequest = async (requestId: string, decision: 'approved' | 'rejected') => {
    setError('');
    setMessage('');

    try {
      await adminResolveRestrictionRequest({
        token: token.trim(),
        requestId,
        reviewedBy: reviewedBy.trim() || 'Campus Admin',
        decision,
        note: note.trim() || undefined,
      });
      await loadRestrictionRequests();
      await loadRegistrations();
      setMessage(`Restriction request ${decision}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve restriction request');
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold">Admin Approval Console</h1>
        <p className="text-sm text-muted-foreground">
          Review student registration, approve/reject enrollment, process restriction or deactivation requests, and control account status.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Admin Session</CardTitle>
          <CardDescription>Provide admin token and reviewer identity for approval logs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input
            placeholder="Admin API token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
          <Input
            placeholder="Reviewed by"
            value={reviewedBy}
            onChange={(e) => setReviewedBy(e.target.value)}
          />
          <Textarea
            placeholder="Review note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={loadRegistrations} disabled={isLoadingRegistrations}>
              {isLoadingRegistrations ? 'Loading registrations...' : 'Load Registrations'}
            </Button>
            <Button type="button" variant="outline" onClick={loadRestrictionRequests} disabled={isLoadingRestrictions}>
              {isLoadingRestrictions ? 'Loading requests...' : 'Load Restriction Requests'}
            </Button>
          </div>
          <div className="text-sm text-muted-foreground">
            Ready for approval: <span className="font-semibold text-foreground">{readyForApproval}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registrations</CardTitle>
          <CardDescription>Use verification filters and run approval workflow actions.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as VerificationStatus | '')}
            className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">All statuses</option>
            {statusFilters.map((item) => (
              <option key={item} value={item}>
                {formatVerificationStatus(item)}
              </option>
            ))}
          </select>

          <div className="space-y-3">
            {registrations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No registration records loaded.</p>
            ) : (
              registrations.map((item) => (
                <div key={item.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{item.full_name}</p>
                      <p className="text-xs text-muted-foreground">{item.matric_number} · {item.department} · {item.level}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge>{formatVerificationStatus(item.verification_status)}</Badge>
                      <Badge variant="outline">{item.payment_status}</Badge>
                      {item.wallet ? <Badge className="bg-emerald-600 text-white">Wallet</Badge> : null}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => approve(item.id)}
                      disabled={item.verification_status !== 'pending_admin_approval'}
                    >
                      Approve
                    </Button>
                    <Button type="button" size="sm" variant="destructive" onClick={() => reject(item.id)}>
                      Reject
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setState(item.id, 'restricted')}>
                      Restrict
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setState(item.id, 'deactivated')}>
                      Deactivate
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setState(item.id, 'active')}>
                      Reactivate
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Restriction / Deactivation Requests</CardTitle>
          <CardDescription>Resolve incoming student account restriction requests.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <select
            value={restrictionFilter}
            onChange={(e) => setRestrictionFilter(e.target.value as RestrictionRequestStatus | '')}
            className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">All request statuses</option>
            <option value="pending">pending</option>
            <option value="approved">approved</option>
            <option value="rejected">rejected</option>
          </select>

          <div className="space-y-3">
            {restrictionRequests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No restriction requests loaded.</p>
            ) : (
              restrictionRequests.map((item) => (
                <div key={item.id} className="rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{item.registration_id}</p>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline">{item.request_type}</Badge>
                      <Badge>{item.status}</Badge>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{item.reason}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => resolveRequest(item.id, 'approved')}
                      disabled={item.status !== 'pending'}
                    >
                      Approve Request
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => resolveRequest(item.id, 'rejected')}
                      disabled={item.status !== 'pending'}
                    >
                      Reject Request
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
