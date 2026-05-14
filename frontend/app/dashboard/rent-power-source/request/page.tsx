'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth-context';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  getStudentRegistration,
  type StudentRegistration,
} from '@/lib/student-registration-api';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertCircle,
  ArrowLeft,
  BatteryCharging,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  UserRoundPlus,
  Wallet,
} from 'lucide-react';

type PricingSummary = {
  requiresQuote: boolean;
  dailyRate: number;
  subtotal: number;
  discount: number;
  discountAmount: number;
  totalAmount: number;
  depositAmount: number;
  totalWithDeposit: number;
};

export default function RentalRequestPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [registration, setRegistration] = useState<StudentRegistration | null>(null);
  const [registrationError, setRegistrationError] = useState('');
  const [isCheckingRegistration, setIsCheckingRegistration] = useState(true);
  const [orderSummary, setOrderSummary] = useState<{
    id: string;
    deviceType: string;
    quantity: number;
    duration: number;
    totalAmount: number | null;
    pricing: PricingSummary | null;
  } | null>(null);
  const [formData, setFormData] = useState({
    deviceType: 'powerbank-10000',
    quantity: '1',
    rentalDurationDays: '7',
    locationAddress: '',
    locationLatitude: '',
    locationLongitude: '',
    pickupDate: '',
    notes: '',
    paymentMethod: 'opay',
      agreeTerms: false,
  });

  useEffect(() => {
    if (isAuthLoading) {
      return;
    }

    if (!user?.registration_id) {
      setRegistration(null);
      setRegistrationError('');
      setIsCheckingRegistration(false);
      return;
    }

    let cancelled = false;

    const loadRegistration = async () => {
      setIsCheckingRegistration(true);
      setRegistrationError('');
      try {
        const currentRegistration = await getStudentRegistration(user.registration_id as string);
        if (!cancelled) {
          setRegistration(currentRegistration);
        }
      } catch (err) {
        if (!cancelled) {
          setRegistration(null);
          setRegistrationError(
            err instanceof Error ? err.message : 'Unable to load your student registration status.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsCheckingRegistration(false);
        }
      }
    };

    void loadRegistration();

    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, user?.registration_id]);

  const calculatePrice: PricingSummary = useMemo(() => {
    const dailyRates: Record<string, number> = {
      'powerbank-10000': 500,
      'powerbank-20000': 800,
    };

    const daysCount = parseInt(formData.rentalDurationDays, 10) || 0;
    const quantityCount = parseInt(formData.quantity, 10) || 1;
    const baseRate = dailyRates[formData.deviceType] || 500;

    let discount = 0;
    if (daysCount >= 30) {
      discount = 0.2;
    } else if (daysCount >= 7) {
      discount = 0.1;
    }

    const subtotal = baseRate * daysCount * quantityCount;
    const discountAmount = subtotal * discount;
    const totalAmount = subtotal - discountAmount;
    const depositAmount = formData.deviceType === 'powerbank-20000' ? 5000 : 3000;

    return {
      requiresQuote: false,
      dailyRate: baseRate,
      subtotal,
      discount: discount * 100,
      discountAmount,
      totalAmount,
      depositAmount,
      totalWithDeposit: totalAmount + depositAmount,
    };
  }, [formData.deviceType, formData.rentalDurationDays, formData.quantity]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      setFormData((prev) => ({
        ...prev,
        [name]: (e.target as HTMLInputElement).checked,
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.agreeTerms) {
      setError('Please agree to the rental terms and conditions.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/rental-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceType: formData.deviceType,
          quantity: formData.quantity,
          rentalDurationDays: formData.rentalDurationDays,
          locationAddress: formData.locationAddress,
          locationLatitude: formData.locationLatitude,
          locationLongitude: formData.locationLongitude,
          pickupDate: formData.pickupDate,
          notes: formData.notes,
          paymentMethod: formData.paymentMethod,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit request');
      }

      setOrderSummary({
        id: data.order.id,
        deviceType: data.order.deviceType,
        quantity: data.order.quantity,
        duration: data.order.duration,
        totalAmount: data.order.totalAmount,
        pricing: data.order.pricing ?? null,
      });
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit request');
    } finally {
      setIsSubmitting(false);
    }
  };

  const deviceLabel =
    {
      'powerbank-10000': 'Power Bank (10,000 mAh)',
      'powerbank-20000': 'Power Bank (20,000 mAh)',
    }[formData.deviceType] ?? 'Power Bank';

  const hasApprovedRegistration = registration?.verification_status === 'approved';
  const hasPaidRegistration = registration?.payment_status === 'paid';
  const hasActiveAccount = Boolean(
    registration?.account_active && !registration?.restricted && !registration?.deactivated
  );
  const hasWallet = Boolean(registration?.wallet);
  const isRentalAccessReady = Boolean(
    registration &&
    hasApprovedRegistration &&
    hasPaidRegistration &&
    hasActiveAccount &&
    hasWallet
  );

  const statusLabel = (value: string) =>
    value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

  if (isAuthLoading || isCheckingRegistration) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <Card>
          <CardContent className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
            <LoaderCircle className="h-5 w-5 animate-spin" />
            Checking your student registration and rental access...
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!user?.registration_id) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-foreground">Start Power Bank Rental</h1>
          <p className="text-sm text-muted-foreground">
            Power bank rental opens after your student registration is created and approved.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRoundPlus className="h-5 w-5" /> Complete Student Registration First
            </CardTitle>
            <CardDescription>
              There is one student registration flow for Darcbugs. Complete registration first, then return here to request rentals.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link href="/student-registration">
              <Button>Open Student Registration</Button>
            </Link>
            <Link href="/dashboard">
              <Button variant="outline">Back to Dashboard</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (registrationError) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-foreground">Start Power Bank Rental</h1>
          <p className="text-sm text-muted-foreground">
            We could not confirm your student registration status yet.
          </p>
        </div>

        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {registrationError}
            </div>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => window.location.reload()}>Refresh</Button>
              <Link href="/student-registration">
                <Button variant="outline">Open Student Registration</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isRentalAccessReady && registration) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-foreground">Start Power Bank Rental</h1>
          <p className="text-sm text-muted-foreground">
            Your rental access is still being prepared. Finish the items below before placing rental requests.
          </p>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Card scanning and your 4-digit PIN happen when staff release a rental. This page only opens fully after your registration is approved and wallet is ready.
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Verification',
              value: statusLabel(registration.verification_status),
              ready: hasApprovedRegistration,
            },
            {
              label: 'Payment',
              value: statusLabel(registration.payment_status),
              ready: hasPaidRegistration,
            },
            {
              label: 'Wallet',
              value: registration.wallet ? 'Created' : 'Pending',
              ready: hasWallet,
            },
            {
              label: 'Account Access',
              value: registration.deactivated
                ? 'Deactivated'
                : registration.restricted
                  ? 'Restricted'
                  : registration.account_active
                    ? 'Active'
                    : 'Pending',
              ready: hasActiveAccount,
            },
          ].map((item) => (
            <Card key={item.label}>
              <CardContent className="space-y-2 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {item.label}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-foreground">{item.value}</p>
                  {item.ready ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>What to do next</CardTitle>
            <CardDescription>
              Use your registration details below for follow-up with Darcbugs staff if needed.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Registration ID: <span className="font-semibold text-foreground">{registration.registration_id}</span>
            </p>
            <p>
              Once approved, your physical access card can be linked to this registration and your wallet will be available for daily rentals.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/student-registration">
                <Button>Review Registration</Button>
              </Link>
              <Link href="/dashboard/settings">
                <Button variant="outline">Open Settings</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Request Submitted
            </CardTitle>
            <CardDescription>
              Your rental request has been received and queued for confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
              <p className="font-medium text-foreground">Rental Summary</p>
              <div className="mt-2 space-y-1 text-muted-foreground">
                <p><span className="font-medium text-foreground">Device:</span> {deviceLabel}</p>
                <p><span className="font-medium text-foreground">Quantity:</span> {formData.quantity}</p>
                <p><span className="font-medium text-foreground">Duration:</span> {formData.rentalDurationDays} day(s)</p>
                <p><span className="font-medium text-foreground">Location:</span> {formData.locationAddress}</p>
                <p><span className="font-medium text-foreground">Rental amount:</span> ₦{(orderSummary?.pricing?.totalAmount ?? calculatePrice.totalAmount).toLocaleString()}</p>
                <p><span className="font-medium text-foreground">Refundable deposit:</span> ₦{(orderSummary?.pricing?.depositAmount ?? calculatePrice.depositAmount).toLocaleString()}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/dashboard/rent-power-source/orders">
                <Button variant="outline">View My Orders</Button>
              </Link>
              <Link href="/dashboard/rent-power-source">
                <Button>Back to Rental Dashboard</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Link href="/dashboard/rent-power-source">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </Link>
        </div>
        <h1 className="font-display text-3xl font-bold text-foreground">Start Power Bank Rental</h1>
        <p className="text-sm text-muted-foreground">
          Your student account is approved. Enter rental details, review pricing, and submit your request.
        </p>
      </div>

      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4" />
          <p>
            Registration approved. Staff will still scan your access card and request your 4-digit PIN before releasing any power bank.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BatteryCharging className="h-5 w-5" /> 1. Rental Details
              </CardTitle>
              <CardDescription>Choose power bank model, quantity, and rental duration.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Power Bank Type</label>
                <select
                  name="deviceType"
                  value={formData.deviceType}
                  onChange={handleInputChange}
                  className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="powerbank-10000">Power Bank (10,000 mAh)</option>
                  <option value="powerbank-20000">Power Bank (20,000 mAh)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Quantity</label>
                  <select
                    name="quantity"
                    value={formData.quantity}
                    onChange={handleInputChange}
                    className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                  >
                    {[1, 2, 3, 4, 5].map((num) => (
                      <option key={num} value={num}>
                        {num} unit{num > 1 ? 's' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Rental Duration</label>
                  <select
                    name="rentalDurationDays"
                    value={formData.rentalDurationDays}
                    onChange={handleInputChange}
                    className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                  >
                    <option value="1">1 day</option>
                    <option value="3">3 days</option>
                    <option value="7">7 days (10% discount)</option>
                    <option value="14">14 days</option>
                    <option value="30">30 days (20% discount)</option>
                    <option value="60">60 days</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                Daily rate for selected unit: <span className="font-semibold text-foreground">₦{calculatePrice.dailyRate.toLocaleString()}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>2. Price Summary</CardTitle>
              <CardDescription>Preview pricing before final submission.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-medium">₦{calculatePrice.subtotal.toLocaleString()}</span>
              </div>
              {calculatePrice.discount > 0 ? (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-emerald-700">Discount ({calculatePrice.discount}%)</span>
                  <span className="font-medium text-emerald-700">-₦{calculatePrice.discountAmount.toLocaleString()}</span>
                </div>
              ) : null}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Rental amount</span>
                <span className="font-medium">₦{calculatePrice.totalAmount.toLocaleString()}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Refundable deposit</span>
                <span className="font-medium">₦{calculatePrice.depositAmount.toLocaleString()}</span>
              </div>
              <div className="border-t border-border pt-3 flex items-center justify-between">
                <span className="font-semibold text-foreground">Total to pay</span>
                <span className="text-xl font-bold text-primary">₦{calculatePrice.totalWithDeposit.toLocaleString()}</span>
              </div>
              <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                Deposit is refundable after successful return in acceptable condition.
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5" /> 3. Campus Pickup Location
              </CardTitle>
              <CardDescription>Tell us where to hand over the power bank.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Hostel / campus address</label>
                <Input
                  type="text"
                  name="locationAddress"
                  placeholder="Hostel or campus address"
                  value={formData.locationAddress}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Latitude (optional)</label>
                  <Input
                    type="text"
                    name="locationLatitude"
                    placeholder="e.g., 6.5244"
                    value={formData.locationLatitude}
                    onChange={handleInputChange}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">Longitude (optional)</label>
                  <Input
                    type="text"
                    name="locationLongitude"
                    placeholder="e.g., 3.3792"
                    value={formData.locationLongitude}
                    onChange={handleInputChange}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Preferred pickup date</label>
                <Input
                  type="date"
                  name="pickupDate"
                  value={formData.pickupDate}
                  onChange={handleInputChange}
                  required
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" /> 4. Payment + Notes
              </CardTitle>
              <CardDescription>Choose a payment method and add any rental notes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {[
                  { value: 'opay', label: 'OPay' },
                  { value: 'bank-transfer', label: 'Bank Transfer' },
                  { value: 'card', label: 'Card Payment' },
                ].map((method) => (
                  <label
                    key={method.value}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border border-input p-3 hover:bg-secondary/20"
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.value}
                      checked={formData.paymentMethod === method.value}
                      onChange={handleInputChange}
                      className="h-4 w-4"
                    />
                    <span className="text-sm font-medium text-foreground">{method.label}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">Special notes (optional)</label>
                <Textarea
                  name="notes"
                  placeholder="Any pickup or return instructions"
                  value={formData.notes}
                  onChange={handleInputChange}
                  rows={4}
                />
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                <div className="flex items-start gap-2">
                  <Wallet className="mt-0.5 h-4 w-4" />
                  <p>
                    Final rental release still depends on wallet balance, account standing, card scan, and PIN confirmation at the office.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5" /> Final Confirmation
            </CardTitle>
            <CardDescription>Confirm terms before submitting your rental request.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex items-start gap-3 rounded-lg border border-input p-4 hover:bg-secondary/20">
              <input
                type="checkbox"
                name="agreeTerms"
                checked={formData.agreeTerms}
                onChange={handleInputChange}
                className="mt-1 h-4 w-4"
                required
              />
              <span className="text-sm text-muted-foreground">
                I agree to the rental terms. I understand return timelines, possible late fees, and that refund of deposit depends on return condition.
              </span>
            </label>

            <div className="flex flex-wrap gap-2">
              <Link href="/dashboard/rent-power-source" className="flex-1 min-w-44">
                <Button variant="outline" className="w-full">Cancel</Button>
              </Link>
              <Button type="submit" className="flex-1 min-w-44" disabled={!formData.agreeTerms || isSubmitting}>
                {isSubmitting ? 'Submitting...' : 'Submit Rental Request'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
