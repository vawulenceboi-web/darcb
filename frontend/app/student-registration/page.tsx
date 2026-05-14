'use client';

import { useEffect, useRef, useState } from 'react';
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
import { formatKycStatus } from '@/lib/registration-status';
import {
  confirmRegistrationPayment,
  getStudentRegistration,
  initiateRegistrationPayment,
  submitRegistrationLiveVerification,
  type StudentRegistration,
} from '@/lib/student-registration-api';
import {
  Camera,
  CheckCircle2,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';

const REGISTRATION_STORAGE_KEY = 'darcbugs.registrationId';
const CLIENT_MIN_BRIGHTNESS = 35;
const CLIENT_MAX_BRIGHTNESS = 225;
const CLIENT_MIN_BLUR_SCORE = 140;

const initialForm = {
  email: '',
  password: '',
  confirm_password: '',
  full_name: '',
  phone_number: '',
  department: '',
  level: '',
  matric_number: '',
  hostel_address: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  access_card_pin: '',
  confirm_access_card_pin: '',
  registration_fee_ngn: 500,
};

type CaptureMetrics = {
  blurScore: number;
  brightness: number;
};

type FaceDetectorResult = {
  boundingBox: DOMRectReadOnly;
};

type FaceDetectorInstance = {
  detect(source: CanvasImageSource): Promise<FaceDetectorResult[]>;
};

declare global {
  interface Window {
    FaceDetector?: new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => FaceDetectorInstance;
  }
}

function analyzeImageData(imageData: ImageData): CaptureMetrics {
  const { data, width, height } = imageData;
  const grayscale = new Float32Array(width * height);
  let brightnessTotal = 0;

  for (let i = 0; i < grayscale.length; i += 1) {
    const offset = i * 4;
    const value = (
      (0.299 * data[offset])
      + (0.587 * data[offset + 1])
      + (0.114 * data[offset + 2])
    );
    grayscale[i] = value;
    brightnessTotal += value;
  }

  const laplacianValues: number[] = [];
  for (let y = 1; y < height - 1; y += 1) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const index = rowOffset + x;
      const laplacian = (
        (4 * grayscale[index])
        - grayscale[index - 1]
        - grayscale[index + 1]
        - grayscale[index - width]
        - grayscale[index + width]
      );
      laplacianValues.push(laplacian);
    }
  }

  const mean = laplacianValues.reduce((sum, value) => sum + value, 0) / Math.max(1, laplacianValues.length);
  const variance = laplacianValues.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / Math.max(1, laplacianValues.length);

  return {
    blurScore: Number(variance.toFixed(2)),
    brightness: Number((brightnessTotal / Math.max(1, grayscale.length)).toFixed(2)),
  };
}

export default function StudentRegistrationPage() {
  const [form, setForm] = useState(initialForm);
  const [registration, setRegistration] = useState<StudentRegistration | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [reviewMessage, setReviewMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isSubmittingCapture, setIsSubmittingCapture] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedImageDataUrl, setCapturedImageDataUrl] = useState('');
  const [captureNote, setCaptureNote] = useState('');
  const [captureBlurScore, setCaptureBlurScore] = useState<number | null>(null);
  const [captureFaceCount, setCaptureFaceCount] = useState<number | null>(null);
  const [captureBrightness, setCaptureBrightness] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const persistRegistration = (next: StudentRegistration) => {
    setRegistration(next);
    setPaymentReference(next.payment_reference ?? '');

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(REGISTRATION_STORAGE_KEY, next.id);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const savedRegistrationId = window.localStorage.getItem(REGISTRATION_STORAGE_KEY)?.trim();
    if (!savedRegistrationId) {
      return;
    }

    let cancelled = false;

    const loadSavedRegistration = async () => {
      try {
        const existing = await getStudentRegistration(savedRegistrationId);
        if (!cancelled) {
          persistRegistration(existing);
        }
      } catch {
        // Best effort: continue with a clean registration session.
      }
    };

    void loadSavedRegistration();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const refreshRegistration = async (registrationId: string) => {
    const latest = await getStudentRegistration(registrationId);
    persistRegistration(latest);
  };

  const hasRegistration = registration !== null;

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    if (!registration) {
      setError('Create your account first.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not supported on this device.');
      return;
    }

    setError('');
    setCaptureNote('');
    setCapturedImageDataUrl('');
    setCaptureBlurScore(null);
    setCaptureFaceCount(null);
    setCaptureBrightness(null);
    setIsCameraStarting(true);

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 720 },
          height: { ideal: 960 },
        },
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      setCameraActive(true);
    } catch {
      setError('Unable to access your camera. Check permission and try again.');
      stopCamera();
    } finally {
      setIsCameraStarting(false);
    }
  };

  const captureLivePhoto = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraActive) {
      setError('Start the camera first.');
      return;
    }

    const width = video.videoWidth || 720;
    const height = video.videoHeight || 960;
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      setError('Unable to capture photo on this browser.');
      return;
    }

    context.drawImage(video, 0, 0, width, height);
    const imageData = context.getImageData(0, 0, width, height);
    const metrics = analyzeImageData(imageData);

    let detectedFaceCount: number | null = null;
    if (typeof window !== 'undefined' && window.FaceDetector) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 2 });
        const faces = await detector.detect(canvas);
        detectedFaceCount = faces.length;
      } catch {
        detectedFaceCount = null;
      }
    }

    if (detectedFaceCount !== null && detectedFaceCount > 1) {
      setError('Only one face should appear in the camera frame.');
      setCaptureNote('');
      return;
    }

    if (metrics.brightness < CLIENT_MIN_BRIGHTNESS) {
      setError('Photo is too dark. Move to better light and retake it.');
      setCaptureNote('');
      return;
    }

    if (metrics.brightness > CLIENT_MAX_BRIGHTNESS) {
      setError('Photo is too bright. Reduce glare and retake it.');
      setCaptureNote('');
      return;
    }

    if (metrics.blurScore < CLIENT_MIN_BLUR_SCORE) {
      setError('Photo is too blurry. Hold still and retake it.');
      setCaptureNote('');
      return;
    }

    setError('');
    setCapturedImageDataUrl(canvas.toDataURL('image/jpeg', 0.92));
    setCaptureBlurScore(metrics.blurScore);
    setCaptureBrightness(metrics.brightness);
    setCaptureFaceCount(detectedFaceCount);
    setCaptureNote('Photo captured. Submit it to continue.');
  };

  const handleSubmitLiveVerification = async () => {
    if (!registration) {
      setError('Create your account first.');
      return;
    }

    if (!capturedImageDataUrl) {
      setError('Capture your live photo first.');
      return;
    }

    setError('');
    setReviewMessage('');
    setIsSubmittingCapture(true);

    try {
      const updated = await submitRegistrationLiveVerification({
        registrationId: registration.id,
        imageDataUrl: capturedImageDataUrl,
        clientBlurScore: captureBlurScore,
        clientFaceCount: captureFaceCount,
      });
      persistRegistration(updated);
      setReviewMessage('Photo accepted. Continue to payment.');
      setCaptureNote('');
      stopCamera();
    } catch (err) {
      try {
        await refreshRegistration(registration.id);
      } catch {
        // Keep the visible error even if refresh fails.
      }
      setError(err instanceof Error ? err.message : 'Unable to verify photo.');
    } finally {
      setIsSubmittingCapture(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (form.password !== form.confirm_password) {
      setError('Password and confirm password must match.');
      return;
    }
    if (!/^\d{4}$/.test(form.access_card_pin)) {
      setError('Access card PIN must be exactly 4 digits.');
      return;
    }
    if (form.access_card_pin !== form.confirm_access_card_pin) {
      setError('PIN and confirm PIN must match.');
      return;
    }

    setError('');
    setReviewMessage('');
    setIsSaving(true);

    try {
      const signupResponse = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email,
          password: form.password,
          registration: {
            full_name: form.full_name,
            phone_number: form.phone_number,
            department: form.department,
            level: form.level,
            matric_number: form.matric_number,
            hostel_address: form.hostel_address,
            emergency_contact_name: form.emergency_contact_name,
            emergency_contact_phone: form.emergency_contact_phone,
            registration_fee_ngn: form.registration_fee_ngn,
            access_card_pin: form.access_card_pin,
          },
        }),
      });

      const signupPayload = (await signupResponse.json().catch(() => ({}))) as {
        error?: string;
        registrationId?: string | null;
      };

      if (!signupResponse.ok) {
        throw new Error(signupPayload.error || 'Failed to create account');
      }

      if (!signupPayload.registrationId) {
        throw new Error('Registration ID was not returned.');
      }

      const created = await getStudentRegistration(signupPayload.registrationId);
      persistRegistration(created);
      setReviewMessage(`Account created. A verification code was sent to ${form.email}. Continue with verification and payment.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account and registration');
    } finally {
      setIsSaving(false);
    }
  };

  const handleInitiatePayment = async () => {
    if (!registration) {
      setError('Complete registration profile first');
      return;
    }

    setError('');
    setReviewMessage('');
    setIsPaying(true);

    try {
      const initiated = await initiateRegistrationPayment(registration.id);
      setPaymentReference(initiated.reference);
      await refreshRegistration(registration.id);
      setReviewMessage(`Payment started. Reference: ${initiated.reference}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate payment');
    } finally {
      setIsPaying(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!registration) {
      setError('Complete registration profile first');
      return;
    }

    if (!paymentReference.trim()) {
      setError('Enter or generate a payment reference first');
      return;
    }

    setError('');
    setReviewMessage('');
    setIsPaying(true);

    try {
      await confirmRegistrationPayment({
        registrationId: registration.id,
        reference: paymentReference.trim(),
        status: 'paid',
      });
      await refreshRegistration(registration.id);
      setReviewMessage('Payment verified. Your registration is now ready for admin approval review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment confirmation failed');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-foreground">Student Registration</h1>
        <p className="text-sm text-muted-foreground">
          {hasRegistration
            ? 'Your account is ready. Complete verification and payment to finish registration.'
            : 'Create your account to begin registration.'}
        </p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Registration fee is <strong>₦500 only</strong> and paid once. After payment, collect your physical access card from a Darcbugs office or retailer.
        Once the card is linked to your account, you can use it for daily power bank rentals.
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {reviewMessage && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {reviewMessage}
        </div>
      )}

      {!hasRegistration ? (
        <div className="mx-auto max-w-2xl">
          <Card>
            <CardHeader>
              <CardTitle>1. Create Your Account</CardTitle>
              <CardDescription>Enter your account, student, and emergency contact details.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleProfileSubmit} className="space-y-3">
                <Input
                  type="email"
                  placeholder="Email address"
                  value={form.email}
                  onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                  required
                />
                <Input
                  type="password"
                  placeholder="Password"
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  required
                />
                <Input
                  type="password"
                  placeholder="Confirm password"
                  value={form.confirm_password}
                  onChange={(e) => setForm((prev) => ({ ...prev, confirm_password: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Full name"
                  value={form.full_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Phone number"
                  value={form.phone_number}
                  onChange={(e) => setForm((prev) => ({ ...prev, phone_number: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Department"
                  value={form.department}
                  onChange={(e) => setForm((prev) => ({ ...prev, department: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Level (e.g., 100L, 300L)"
                  value={form.level}
                  onChange={(e) => setForm((prev) => ({ ...prev, level: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Matric number"
                  value={form.matric_number}
                  onChange={(e) => setForm((prev) => ({ ...prev, matric_number: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Hostel / address"
                  value={form.hostel_address}
                  onChange={(e) => setForm((prev) => ({ ...prev, hostel_address: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Emergency contact name"
                  value={form.emergency_contact_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, emergency_contact_name: e.target.value }))}
                  required
                />
                <Input
                  placeholder="Emergency contact phone"
                  value={form.emergency_contact_phone}
                  onChange={(e) => setForm((prev) => ({ ...prev, emergency_contact_phone: e.target.value }))}
                  required
                />
                <Input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  placeholder="4-digit access card PIN"
                  value={form.access_card_pin}
                  onChange={(e) => setForm((prev) => ({ ...prev, access_card_pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                  required
                />
                <Input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  placeholder="Confirm 4-digit PIN"
                  value={form.confirm_access_card_pin}
                  onChange={(e) => setForm((prev) => ({ ...prev, confirm_access_card_pin: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                  required
                />
                <Input
                  type="number"
                  placeholder="Registration fee (NGN)"
                  min={500}
                  max={500}
                  value={form.registration_fee_ngn}
                  readOnly
                  required
                />

                <Button type="submit" disabled={isSaving} className="w-full">
                  {isSaving ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" /> Creating account...
                    </>
                  ) : (
                    'Create Student Account'
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Account Created</CardTitle>
              <CardDescription>Continue with verification and payment to finish registration.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <Badge variant="secondary">Registration ID: {registration.registration_id || registration.id}</Badge>
              <p>Check your email for the one-time code needed to activate your login.</p>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <Card>
          <CardHeader>
            <CardTitle>2. Identity Verification</CardTitle>
            <CardDescription>
              Use your live camera only. Gallery upload is not allowed.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              Keep your face clear, stay alone in the frame, and use good lighting.
            </div>
            <div className="overflow-hidden rounded-xl border border-border bg-black/5">
              {capturedImageDataUrl ? (
                <img
                  src={capturedImageDataUrl}
                  alt="Captured live photo"
                  className="h-[320px] w-full object-cover"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-[320px] w-full bg-black object-cover"
                />
              )}
              <canvas ref={canvasRef} className="hidden" />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void startCamera()}
                disabled={!registration || isCameraStarting || isSubmittingCapture}
              >
                {isCameraStarting ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" /> Starting camera...
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" /> {cameraActive ? 'Restart Camera' : 'Start Camera'}
                  </>
                )}
              </Button>
              <Button
                type="button"
                onClick={() => void captureLivePhoto()}
                disabled={!registration || !cameraActive || isSubmittingCapture}
              >
                Capture Photo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCapturedImageDataUrl('');
                  setCaptureNote('');
                  setCaptureBlurScore(null);
                  setCaptureFaceCount(null);
                  setCaptureBrightness(null);
                  if (!cameraActive) {
                    void startCamera();
                  }
                }}
                disabled={!registration || isSubmittingCapture}
              >
                <RotateCcw className="h-4 w-4" /> Retake
              </Button>
              <Button
                type="button"
                onClick={() => void handleSubmitLiveVerification()}
                disabled={!registration || !capturedImageDataUrl || isSubmittingCapture}
              >
                {isSubmittingCapture ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" /> Submit Photo
                  </>
                )}
              </Button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Verification status</p>
              <div className="space-y-2 rounded-md border border-input bg-background px-3 py-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span>Status</span>
                  {registration?.kyc.status === 'verified' ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" /> Verified
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{formatKycStatus(registration?.kyc.status)}</span>
                  )}
                </div>
                {captureNote ? (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-700">
                    {captureNote}
                  </div>
                ) : null}
                {registration?.kyc.last_error ? (
                  <div className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-destructive">
                    {registration.kyc.last_error}
                  </div>
                ) : null}
                {captureBrightness !== null ? (
                  <div className="flex items-center justify-between gap-3">
                    <span>Photo quality</span>
                    <span className="text-muted-foreground">
                      {captureBlurScore !== null ? 'clear' : 'pending'}
                      {captureFaceCount !== null ? ` · faces: ${captureFaceCount}` : ''}
                    </span>
                  </div>
                ) : null}
                {registration?.kyc.verified_at ? (
                  <div className="flex items-center justify-between gap-3">
                    <span>Verified at</span>
                    <span className="text-muted-foreground">{new Date(registration.kyc.verified_at).toLocaleString()}</span>
                  </div>
                ) : null}
                {!registration ? (
                  <div className="text-muted-foreground">Create your account first.</div>
                ) : null}
              </div>
            </div>
          </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>3. Registration Fee Payment</CardTitle>
                  <CardDescription>Pay the fixed ₦500 registration fee.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Input
                    placeholder="Payment reference"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    disabled={!registration || isPaying}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={handleInitiatePayment} disabled={!registration || isPaying}>
                      <Wallet className="h-4 w-4" /> Initiate Payment
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleConfirmPayment}
                      disabled={!registration || isPaying}
                    >
                      Confirm Payment
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => registration && refreshRegistration(registration.id)}
                      disabled={!registration}
                    >
                      Refresh Status
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>4. Activation Info</CardTitle>
                  <CardDescription>What happens after registration.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    Save your <strong>Registration ID</strong>. Darcbugs staff will use it to tie your physical access card to your account.
                  </p>
                  <p>
                    Your card stays dummy until linked and activated by admin.
                  </p>
                  <p>
                    After payment and verification, your registration will be reviewed before activation.
                  </p>
                  <p>
                    After activation, card scans still require your 4-digit PIN before rental starts.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
