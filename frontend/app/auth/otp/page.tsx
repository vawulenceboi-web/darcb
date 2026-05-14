'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { OTPInput } from '@/components/otp-input';

export default function OtpPage() {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const searchParams = useSearchParams();
  const email = searchParams.get('email');
  const { verifyOtp, resendOtp } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!email) {
      router.push('/auth/login');
    }
  }, [email, router]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      if (otp.length !== 6) {
        setError('Please enter a 6-digit code');
        return;
      }

      if (!email) {
        setError('Missing email for verification');
        return;
      }

      await verifyOtp(otp, email);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    setError('');

    try {
      if (!email) {
        setError('Missing email for resend');
        return;
      }
      await resendOtp(email);
      setResendTimer(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend OTP');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold text-foreground">Verify Email</h1>
        <p className="text-sm text-muted-foreground">
          {email && (
            <>
              We sent a code to <span className="font-medium">{email}</span>
            </>
          )}
        </p>
      </div>

      <form onSubmit={handleVerify} className="space-y-4">
        {error && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground">
            Enter Code
          </label>
          <OTPInput value={otp} onChange={setOtp} disabled={isLoading} />
          <p className="text-xs text-muted-foreground text-center">
            Enter the 6-digit code sent to your email
          </p>
        </div>

        <Button
          type="submit"
          disabled={isLoading || otp.length !== 6}
          className="w-full h-10 bg-primary hover:bg-primary/90"
        >
          {isLoading ? 'Verifying...' : 'Verify'}
        </Button>
      </form>

      <div className="text-center">
        <p className="text-sm text-muted-foreground">Didn&apos;t receive the code?</p>
        <Button
          type="button"
          variant="ghost"
          onClick={handleResend}
          disabled={isResending || resendTimer > 0}
          className="mt-1"
        >
          {resendTimer > 0
            ? `Resend in ${resendTimer}s`
            : isResending
              ? 'Sending...'
              : 'Resend Code'}
        </Button>
      </div>
    </div>
  );
}
