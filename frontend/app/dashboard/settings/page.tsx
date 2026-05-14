'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  createRestrictionRequest,
  listRestrictionRequests,
  type RestrictionRequest,
  type RestrictionType,
} from '@/lib/student-registration-api';
import {
  Settings,
  Lock,
  Trash2,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react';

const REGISTRATION_STORAGE_KEY = 'darcbugs.registrationId';

type SettingsTab = 'profile' | 'password' | 'account-control' | 'danger';

export default function SettingsPage() {
  const { user, changePassword, deleteAccount } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const [registrationId, setRegistrationId] = useState('');
  const [restrictionType, setRestrictionType] = useState<RestrictionType>('restriction');
  const [restrictionReason, setRestrictionReason] = useState('');
  const [restrictionRequests, setRestrictionRequests] = useState<RestrictionRequest[]>([]);
  const [restrictionError, setRestrictionError] = useState('');
  const [restrictionMessage, setRestrictionMessage] = useState('');
  const [isLoadingRestrictions, setIsLoadingRestrictions] = useState(false);
  const [isSubmittingRestriction, setIsSubmittingRestriction] = useState(false);

  useEffect(() => {
    if (user?.registration_id) {
      setRegistrationId(user.registration_id);
      return;
    }

    if (typeof window === 'undefined') {
      return;
    }

    const stored = window.localStorage.getItem(REGISTRATION_STORAGE_KEY)?.trim();
    if (stored) {
      setRegistrationId(stored);
    }
  }, [user?.registration_id]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const trimmed = registrationId.trim();
    if (trimmed) {
      window.localStorage.setItem(REGISTRATION_STORAGE_KEY, trimmed);
    }
  }, [registrationId]);

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      await deleteAccount();
      router.push('/auth/login');
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!passwordForm.currentPassword || !passwordForm.newPassword) {
      setPasswordError('Please fill in all required fields');
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New passwords do not match');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordSuccess('Password updated successfully');
      setPasswordForm({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'Failed to update password');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const loadRestrictionRequests = async () => {
    const trimmedId = registrationId.trim();
    if (!trimmedId) {
      setRestrictionError('Registration ID is required');
      return;
    }

    setRestrictionError('');
    setRestrictionMessage('');
    setIsLoadingRestrictions(true);

    try {
      const items = await listRestrictionRequests(trimmedId);
      setRestrictionRequests(items);
      setRestrictionMessage('Account-control requests loaded.');
    } catch (error) {
      setRestrictionError(error instanceof Error ? error.message : 'Failed to load requests');
    } finally {
      setIsLoadingRestrictions(false);
    }
  };

  const submitRestrictionRequest = async () => {
    const trimmedId = registrationId.trim();
    if (!trimmedId) {
      setRestrictionError('Registration ID is required');
      return;
    }

    if (restrictionReason.trim().length < 8) {
      setRestrictionError('Reason must be at least 8 characters');
      return;
    }

    setRestrictionError('');
    setRestrictionMessage('');
    setIsSubmittingRestriction(true);

    try {
      await createRestrictionRequest({
        registrationId: trimmedId,
        requestType: restrictionType,
        reason: restrictionReason.trim(),
      });
      setRestrictionReason('');
      await loadRestrictionRequests();
      setRestrictionMessage('Account control request submitted for admin review.');
    } catch (error) {
      setRestrictionError(error instanceof Error ? error.message : 'Failed to submit request');
    } finally {
      setIsSubmittingRestriction(false);
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'profile', label: 'Profile' },
    { id: 'password', label: 'Change Password' },
    { id: 'account-control', label: 'Account Control' },
    { id: 'danger', label: 'Danger Zone' },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
          <Settings className="w-8 h-8 text-primary" />
          Settings
        </h1>
        <p className="text-muted-foreground">
          Manage your account and preferences
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="md:col-span-1">
          <Card className="p-0 overflow-hidden">
            <div className="space-y-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full text-left px-4 py-3 border-b border-border last:border-0 transition-colors ${
                    activeTab === tab.id
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'text-foreground hover:bg-secondary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </Card>
        </div>

        <div className="md:col-span-3">
          {activeTab === 'profile' && (
            <Card className="p-6 space-y-6">
              <div>
                <h2 className="text-xl font-bold text-foreground mb-4">
                  Profile Information
                </h2>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">
                      Email Address
                    </label>
                    <Input
                      type="email"
                      value={user?.email || ''}
                      disabled
                      className="h-10 bg-muted"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">
                      Account Status
                    </label>
                    <Input
                      type="text"
                      value={user?.verified ? 'Verified' : 'Unverified'}
                      disabled
                      className="h-10 bg-muted"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Contact support to change your email address.
                  </p>
                </div>
              </div>

              <div className="border-t border-border pt-6">
                <h3 className="font-semibold text-foreground mb-3">
                  Notification Settings
                </h3>
                <div className="space-y-3">
                  {[
                    'Email notifications for rental status updates',
                    'Delivery and return reminders',
                    'Account and wallet activity alerts',
                  ].map((setting, idx) => (
                    <div key={idx} className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        defaultChecked
                        id={`setting-${idx}`}
                        className="w-4 h-4 rounded border-border cursor-pointer"
                      />
                      <label
                        htmlFor={`setting-${idx}`}
                        className="text-sm text-foreground cursor-pointer"
                      >
                        {setting}
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-border pt-6">
                <Button className="bg-primary hover:bg-primary/90">
                  Save Changes
                </Button>
              </div>
            </Card>
          )}

          {activeTab === 'password' && (
            <Card className="p-6 space-y-6">
              <div>
                <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
                  <Lock className="w-5 h-5" />
                  Change Password
                </h2>
                <form className="space-y-4" onSubmit={handlePasswordSubmit}>
                  {passwordError && (
                    <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3 text-sm text-destructive">
                      {passwordError}
                    </div>
                  )}
                  {passwordSuccess && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-sm text-emerald-700">
                      {passwordSuccess}
                    </div>
                  )}
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">
                      Current Password
                    </label>
                    <Input
                      type="password"
                      placeholder="Enter current password"
                      className="h-10"
                      value={passwordForm.currentPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">
                      New Password
                    </label>
                    <Input
                      type="password"
                      placeholder="Enter new password"
                      className="h-10"
                      value={passwordForm.newPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, newPassword: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-foreground">
                      Confirm New Password
                    </label>
                    <Input
                      type="password"
                      placeholder="Confirm new password"
                      className="h-10"
                      value={passwordForm.confirmPassword}
                      onChange={(e) =>
                        setPasswordForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                      }
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Password must be at least 8 characters long.
                  </p>
                  <Button
                    className="bg-primary hover:bg-primary/90"
                    type="submit"
                    disabled={isUpdatingPassword}
                  >
                    {isUpdatingPassword ? 'Updating...' : 'Update Password'}
                  </Button>
                </form>
              </div>
            </Card>
          )}

          {activeTab === 'account-control' && (
            <Card className="p-6 space-y-6">
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-foreground mb-1 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5" />
                  Account Restriction / Deactivation
                </h2>
                <p className="text-sm text-muted-foreground">
                  This has been moved from registration. Use your Registration ID to submit account control requests for manual risk review.
                </p>
              </div>

              {restrictionError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {restrictionError}
                </div>
              )}

              {restrictionMessage && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                  {restrictionMessage}
                </div>
              )}

              <div className="space-y-3">
                <Input
                  placeholder="Registration ID"
                  value={registrationId}
                  onChange={(e) => setRegistrationId(e.target.value)}
                />
                <select
                  value={restrictionType}
                  onChange={(e) => setRestrictionType(e.target.value as RestrictionType)}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="restriction">Restriction Request</option>
                  <option value="deactivation">Deactivation Request</option>
                </select>
                <Textarea
                  placeholder="Reason for this request"
                  value={restrictionReason}
                  onChange={(e) => setRestrictionReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={loadRestrictionRequests}
                    disabled={isLoadingRestrictions}
                  >
                    {isLoadingRestrictions ? 'Loading...' : 'Load Request History'}
                  </Button>
                  <Button
                    type="button"
                    onClick={submitRestrictionRequest}
                    disabled={isSubmittingRestriction}
                  >
                    {isSubmittingRestriction ? 'Submitting...' : 'Submit Request'}
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Request History</p>
                {restrictionRequests.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No requests found for this registration ID.</p>
                ) : (
                  <div className="space-y-2">
                    {restrictionRequests.map((item) => (
                      <div key={item.id} className="rounded-lg border p-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">{item.request_type}</Badge>
                          <Badge>{item.status}</Badge>
                        </div>
                        <p className="mt-2 text-muted-foreground">{item.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}

          {activeTab === 'danger' && (
            <Card className="p-6 space-y-6 border-destructive/20">
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-4 bg-destructive/5 border border-destructive/20 rounded-lg">
                  <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-foreground">
                      Danger Zone
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      These actions cannot be undone. Please be careful.
                    </p>
                  </div>
                </div>

                <div className="border-t border-border pt-4">
                  <h3 className="font-semibold text-foreground mb-3">
                    Delete Account
                  </h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    Once you delete your account, there is no going back. Please
                    be certain.
                  </p>

                  {!showDeleteConfirm ? (
                    <Button
                      variant="destructive"
                      className="gap-2"
                      onClick={() => setShowDeleteConfirm(true)}
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Account</span>
                    </Button>
                  ) : (
                    <div className="space-y-3 p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                      <p className="text-sm font-semibold text-foreground">
                        Are you sure? This action cannot be undone.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="destructive"
                          disabled={isDeleting}
                          onClick={handleDeleteAccount}
                        >
                          {isDeleting ? 'Deleting...' : 'Yes, Delete'}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => setShowDeleteConfirm(false)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
