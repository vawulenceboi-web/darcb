'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type ScanChannel = 'pdf417' | 'qr' | 'manual';
type ScannerSource = 'camera' | 'usb' | 'manual' | 'sync';
type ScanLogStatus = 'validated' | 'queued' | 'sync_failed' | 'invalid' | 'network_failed';

type StaffSession = {
  staff: {
    email: string;
    role: string;
    permissions: string[];
  };
};

type StaffScanResult = {
  scan: {
    is_valid: boolean;
    message: string;
    card_id: string | null;
    status: string | null;
    last_scanned_at?: string | null;
  };
  eligibility: {
    allowed: boolean;
    message: string;
    registration_id: string | null;
    wallet_balance_ngn: number | null;
    active_rentals: number;
    outstanding_penalties_ngn: number;
    blocked_account: boolean;
  } | null;
};

type PendingScan = {
  id: string;
  payload: string;
  scanChannel: ScanChannel;
  staffMode: boolean;
  scannerRef: string;
  capturedAt: string;
  source: ScannerSource;
  attempts: number;
};

type ScanLogEntry = {
  id: string;
  capturedAt: string;
  payloadPreview: string;
  channel: ScanChannel;
  source: ScannerSource;
  status: ScanLogStatus;
  message: string;
  cardId: string | null;
};

type CameraDevice = {
  deviceId: string;
  label: string;
};

type DetectorResult = {
  rawValue?: string;
  format?: string;
};

type DetectorInstance = {
  detect: (source: ImageBitmapSource) => Promise<DetectorResult[]>;
};

type DetectorCtor = {
  new (options?: { formats?: string[] }): DetectorInstance;
  getSupportedFormats: () => Promise<string[]>;
};

const QUEUE_STORAGE_KEY = 'darcbugs.staff.scanner.queue.v1';
const LOG_STORAGE_KEY = 'darcbugs.staff.scanner.logs.v1';
const MAX_LOGS = 80;
const DUPLICATE_COOLDOWN_MS = 3000;
const CAMERA_SCAN_INTERVAL_MS = 220;

function parseResponse<T>(res: Response): Promise<T> {
  return res.json().catch(() => ({} as T));
}

function safePreview(payload: string, max = 36): string {
  if (payload.length <= max) {
    return payload;
  }
  return `${payload.slice(0, max)}...`;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalArray<T>(key: string): T[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function saveLocalArray<T>(key: string, value: T[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage errors; scanner still works without persistence.
  }
}

function toScanChannel(format: string | undefined): ScanChannel {
  if (format === 'pdf417') {
    return 'pdf417';
  }
  if (format === 'qr_code') {
    return 'qr';
  }
  return 'manual';
}

function inferScanChannelFromPayload(payload: string): ScanChannel {
  if (payload.startsWith('DBGQR1|')) {
    return 'qr';
  }
  if (payload.startsWith('DBGCARD1|')) {
    return 'pdf417';
  }
  return 'manual';
}

function getBarcodeDetectorCtor(): DetectorCtor | null {
  const value = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  return value ?? null;
}

export default function StaffScannerPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<DetectorInstance | null>(null);
  const cameraScanIntervalRef = useRef<number | null>(null);
  const detectorBusyRef = useRef(false);

  const lastProcessedPayloadRef = useRef('');
  const lastProcessedAtRef = useRef(0);

  const [session, setSession] = useState<StaffSession | null>(null);
  const [sessionError, setSessionError] = useState('');

  const [isOnline, setIsOnline] = useState(true);
  const [isStaffMode, setIsStaffMode] = useState(true);

  const [supportedFormats, setSupportedFormats] = useState<string[]>([]);
  const [cameraSupported, setCameraSupported] = useState(false);
  const [cameraDevices, setCameraDevices] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const [scannerRefValue, setScannerRefValue] = useState('Office Desk Scanner');
  const [usbPayload, setUsbPayload] = useState('');
  const [manualPayload, setManualPayload] = useState('');

  const [latestResult, setLatestResult] = useState<StaffScanResult | null>(null);
  const [scanLogs, setScanLogs] = useState<ScanLogEntry[]>([]);
  const [queue, setQueue] = useState<PendingScan[]>([]);

  const [isBusy, setIsBusy] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const pendingCount = queue.length;

  const supportedFormatText = useMemo(() => {
    if (!cameraSupported) {
      return 'none';
    }
    if (!supportedFormats.length) {
      return 'detector available';
    }
    return supportedFormats.join(', ');
  }, [cameraSupported, supportedFormats]);

  const appendLog = (entry: Omit<ScanLogEntry, 'id'>) => {
    setScanLogs((prev) => {
      const next: ScanLogEntry[] = [{ ...entry, id: createId('log') }, ...prev].slice(0, MAX_LOGS);
      saveLocalArray(LOG_STORAGE_KEY, next);
      return next;
    });
  };

  const setQueueAndPersist = (next: PendingScan[]) => {
    setQueue(next);
    saveLocalArray(QUEUE_STORAGE_KEY, next);
  };

  const addQueueItem = (item: PendingScan) => {
    setQueue((prev) => {
      const next = [...prev, item];
      saveLocalArray(QUEUE_STORAGE_KEY, next);
      return next;
    });
  };

  const stopCamera = () => {
    if (cameraScanIntervalRef.current !== null) {
      window.clearInterval(cameraScanIntervalRef.current);
      cameraScanIntervalRef.current = null;
    }

    const stream = mediaStreamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }

    setCameraActive(false);
  };

  const loadCameraDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return;
    }

    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices
      .filter((device) => device.kind === 'videoinput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Camera ${index + 1}`,
      }));

    setCameraDevices(cameras);

    if (!selectedCameraId && cameras.length > 0) {
      const preferred = cameras.find((item) => /back|rear|environment/i.test(item.label));
      setSelectedCameraId(preferred?.deviceId || cameras[0].deviceId);
    }
  };

  const runValidation = async (
    payload: string,
    scanChannel: ScanChannel,
    source: ScannerSource,
    fromQueue = false,
    options?: { staffMode?: boolean; scannerRef?: string },
  ): Promise<{ ok: boolean; retriable: boolean }> => {
    const trimmed = payload.trim();
    if (trimmed.length < 8) {
      appendLog({
        capturedAt: new Date().toISOString(),
        payloadPreview: safePreview(trimmed),
        channel: scanChannel,
        source,
        status: 'invalid',
        message: 'Payload too short',
        cardId: null,
      });
      if (!fromQueue) {
        setError('Scanned payload is too short.');
      }
      return { ok: false, retriable: false };
    }

    if (!fromQueue) {
      const now = Date.now();
      if (
        lastProcessedPayloadRef.current === trimmed
        && now - lastProcessedAtRef.current < DUPLICATE_COOLDOWN_MS
      ) {
        return { ok: false, retriable: false };
      }
      lastProcessedPayloadRef.current = trimmed;
      lastProcessedAtRef.current = now;
    }

    const offline = !navigator.onLine;
    const staffMode = options?.staffMode ?? isStaffMode;
    const scannerRef = options?.scannerRef ?? (scannerRefValue.trim() || 'Office Desk Scanner');
    if (offline) {
      const pending: PendingScan = {
        id: createId('pending'),
        payload: trimmed,
        scanChannel,
        staffMode,
        scannerRef,
        capturedAt: new Date().toISOString(),
        source,
        attempts: 0,
      };

      addQueueItem(pending);
      appendLog({
        capturedAt: pending.capturedAt,
        payloadPreview: safePreview(trimmed),
        channel: scanChannel,
        source,
        status: 'queued',
        message: 'Offline: queued for sync',
        cardId: null,
      });

      if (!fromQueue) {
        setMessage('Offline detected. Scan queued and will sync automatically.');
      }
      return { ok: false, retriable: true };
    }

    try {
      const endpoint = staffMode ? '/api/staff/card-scan' : '/api/admin/cards';
      const body = staffMode
        ? {
            payload: trimmed,
            scanChannel,
            scannerRef,
          }
        : {
            action: 'validate_scan',
            payload: trimmed,
            scanChannel,
            scannerRef,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payloadResponse = await parseResponse<
        | StaffScanResult
        | { result: StaffScanResult['scan'] }
        | { error?: string }
      >(res);

      if (!res.ok) {
        const errorMessage =
          (payloadResponse as { error?: string }).error
          || 'Validation request failed';

        const isRetriable = res.status >= 500;

        appendLog({
          capturedAt: new Date().toISOString(),
          payloadPreview: safePreview(trimmed),
          channel: scanChannel,
          source,
          status: isRetriable ? 'network_failed' : 'invalid',
          message: errorMessage,
          cardId: null,
        });

        if (!fromQueue) {
          setError(errorMessage);
        }

        return { ok: false, retriable: isRetriable };
      }

      const normalized: StaffScanResult = staffMode
        ? (payloadResponse as StaffScanResult)
        : {
            scan: (payloadResponse as { result: StaffScanResult['scan'] }).result,
            eligibility: null,
          };

      setLatestResult(normalized);
      appendLog({
        capturedAt: new Date().toISOString(),
        payloadPreview: safePreview(trimmed),
        channel: scanChannel,
        source,
        status: 'validated',
        message: normalized.scan.message,
        cardId: normalized.scan.card_id,
      });

      if (!fromQueue) {
        setMessage(
          normalized.scan.is_valid
            ? 'Card scan validated successfully.'
            : 'Card scan processed: card is invalid or blocked.',
        );
      }

      return { ok: true, retriable: false };
    } catch {
      appendLog({
        capturedAt: new Date().toISOString(),
        payloadPreview: safePreview(trimmed),
        channel: scanChannel,
        source,
        status: 'network_failed',
        message: 'Network failure while validating scan',
        cardId: null,
      });

      if (!fromQueue) {
        const pending: PendingScan = {
          id: createId('pending'),
          payload: trimmed,
          scanChannel,
          staffMode,
          scannerRef,
          capturedAt: new Date().toISOString(),
          source,
          attempts: 0,
        };
        addQueueItem(pending);
        setMessage('Network failure: scan queued for retry.');
      }

      return { ok: false, retriable: true };
    }
  };

  const syncQueue = async () => {
    if (isSyncing || !queue.length || !navigator.onLine) {
      return;
    }

    setIsSyncing(true);
    setError('');

    try {
      const pending = [...queue];
      const remaining: PendingScan[] = [];

      for (const item of pending) {
        const result = await runValidation(item.payload, item.scanChannel, 'sync', true, {
          staffMode: item.staffMode,
          scannerRef: item.scannerRef,
        });

        if (!result.ok && result.retriable) {
          remaining.push({ ...item, attempts: item.attempts + 1 });
          appendLog({
            capturedAt: new Date().toISOString(),
            payloadPreview: safePreview(item.payload),
            channel: item.scanChannel,
            source: 'sync',
            status: 'sync_failed',
            message: 'Sync retry deferred',
            cardId: null,
          });
        }
      }

      setQueueAndPersist(remaining);
      if (!remaining.length) {
        setMessage('Queued scans synchronized successfully.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    setError('');

    const detectorCtor = getBarcodeDetectorCtor();
    if (!detectorCtor) {
      setCameraError('Camera scanning is not supported in this browser. Use USB/manual fallback.');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser.');
      return;
    }

    stopCamera();

    try {
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: selectedCameraId
          ? { deviceId: { exact: selectedCameraId } }
          : { facingMode: { ideal: 'environment' } },
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      mediaStreamRef.current = stream;

      const video = videoRef.current;
      if (!video) {
        setCameraError('Camera preview element is unavailable.');
        return;
      }

      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();

      await loadCameraDevices();

      if (!detectorRef.current) {
        const targetFormats = supportedFormats.filter((item) => item === 'pdf417' || item === 'qr_code');
        detectorRef.current = new detectorCtor({ formats: targetFormats.length ? targetFormats : undefined });
      }

      cameraScanIntervalRef.current = window.setInterval(async () => {
        const detector = detectorRef.current;
        const player = videoRef.current;

        if (!detector || !player || player.readyState < 2 || detectorBusyRef.current) {
          return;
        }

        detectorBusyRef.current = true;
        try {
          const found = await detector.detect(player);
          const withPayload = found.find((item) => typeof item.rawValue === 'string' && item.rawValue.trim().length >= 8);
          if (!withPayload?.rawValue) {
            return;
          }

          const channel = toScanChannel(withPayload.format);
          void runValidation(withPayload.rawValue.trim(), channel, 'camera');
        } catch {
          // Ignore per-frame decode errors.
        } finally {
          detectorBusyRef.current = false;
        }
      }, CAMERA_SCAN_INTERVAL_MS);

      setCameraActive(true);
      setMessage('Camera started. Point to PDF417 or QR code.');
    } catch {
      setCameraError('Unable to access camera. Check permission and HTTPS context.');
      stopCamera();
    }
  };

  const submitUsb = async () => {
    if (!usbPayload.trim()) {
      setError('Scan input is empty.');
      return;
    }

    setIsBusy(true);
    setError('');
    setMessage('');

    try {
      const channel = inferScanChannelFromPayload(usbPayload.trim());
      await runValidation(usbPayload.trim(), channel, 'usb');
      setUsbPayload('');
    } finally {
      setIsBusy(false);
    }
  };

  const submitManual = async () => {
    if (!manualPayload.trim()) {
      setError('Manual payload is empty.');
      return;
    }

    setIsBusy(true);
    setError('');
    setMessage('');

    try {
      const channel = inferScanChannelFromPayload(manualPayload.trim());
      await runValidation(manualPayload.trim(), channel, 'manual');
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    setQueue(readLocalArray<PendingScan>(QUEUE_STORAGE_KEY));
    setScanLogs(readLocalArray<ScanLogEntry>(LOG_STORAGE_KEY));
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncQueue();
    };

    const onOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [queue.length]);

  useEffect(() => {
    const loadSession = async () => {
      setSessionError('');
      try {
        const res = await fetch('/api/staff/session', { cache: 'no-store' });
        const payload = await parseResponse<StaffSession | { error?: string }>(res);
        if (!res.ok) {
          const messageText = (payload as { error?: string }).error || 'Unable to load staff session';
          throw new Error(messageText);
        }

        setSession(payload as StaffSession);
      } catch (err) {
        setSessionError(err instanceof Error ? err.message : 'Unable to load staff session');
      }
    };

    void loadSession();
  }, []);

  useEffect(() => {
    const initDetector = async () => {
      const detectorCtor = getBarcodeDetectorCtor();
      if (!detectorCtor) {
        setCameraSupported(false);
        return;
      }

      setCameraSupported(true);

      try {
        const formats = await detectorCtor.getSupportedFormats();
        setSupportedFormats(formats);
        const targetFormats = formats.filter((item) => item === 'pdf417' || item === 'qr_code');
        detectorRef.current = new detectorCtor({ formats: targetFormats.length ? targetFormats : undefined });
      } catch {
        setSupportedFormats([]);
        detectorRef.current = new detectorCtor({ formats: ['pdf417', 'qr_code'] });
      }
    };

    void initDetector();
    void loadCameraDevices();

    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (isOnline && queue.length > 0) {
      void syncQueue();
    }
  }, [isOnline, queue.length]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground">Staff Card Scanner</h1>
        <p className="text-sm text-muted-foreground">
          Browser-based PDF417 and QR scanner with camera + USB wedge input, realtime validation, scan logging, and offline-safe sync.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant={isOnline ? 'default' : 'destructive'}>{isOnline ? 'online' : 'offline'}</Badge>
          <Badge variant="outline">camera: {cameraSupported ? 'supported' : 'fallback only'}</Badge>
          <Badge variant="outline">formats: {supportedFormatText}</Badge>
          <Badge variant="outline">pending sync: {pendingCount}</Badge>
        </div>
      </div>

      {sessionError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{sessionError}</div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : null}

      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Scanner Controls</CardTitle>
            <CardDescription>
              Configure staff mode, scanner reference, and queue sync behavior.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span>Staff scanning mode</span>
                <input
                  type="checkbox"
                  checked={isStaffMode}
                  onChange={(event) => setIsStaffMode(event.target.checked)}
                />
              </label>
              <Button type="button" variant="outline" onClick={() => void syncQueue()} disabled={isSyncing || !pendingCount}>
                {isSyncing ? 'Syncing...' : `Sync queued scans (${pendingCount})`}
              </Button>
            </div>

            <Input
              placeholder="Scanner reference"
              value={scannerRefValue}
              onChange={(event) => setScannerRefValue(event.target.value)}
            />

            <p className="text-xs text-muted-foreground">
              Staff mode uses <code>/api/staff/card-scan</code> and includes rental eligibility in results.
              Validation-only mode uses <code>/api/admin/cards</code> with <code>validate_scan</code> action.
            </p>

            {session?.staff ? (
              <p className="text-xs text-muted-foreground">
                Signed in as {session.staff.email} ({session.staff.role}) · permissions: {session.staff.permissions.join(', ') || 'none'}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Camera Scanner</CardTitle>
            <CardDescription>Realtime camera scanning for PDF417 and QR codes.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="overflow-hidden rounded-md border bg-black/90">
              <video ref={videoRef} className="h-72 w-full object-cover" muted playsInline />
            </div>

            {cameraError ? <p className="text-sm text-destructive">{cameraError}</p> : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <select
                className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                value={selectedCameraId}
                onChange={(event) => setSelectedCameraId(event.target.value)}
              >
                {cameraDevices.length === 0 ? <option value="">Default camera</option> : null}
                {cameraDevices.map((item) => (
                  <option key={item.deviceId} value={item.deviceId}>{item.label}</option>
                ))}
              </select>

              <div className="flex gap-2">
                <Button type="button" onClick={() => void startCamera()} disabled={cameraActive || isBusy}>
                  Start camera
                </Button>
                <Button type="button" variant="outline" onClick={stopCamera} disabled={!cameraActive}>
                  Stop
                </Button>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              For best results: steady camera, good lighting, keep barcode centered for 0.5-1s.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>USB Scanner Input</CardTitle>
            <CardDescription>Keyboard-wedge scanners can type here and auto-submit on Enter.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              placeholder="Focus this field and scan with USB device"
              value={usbPayload}
              onChange={(event) => setUsbPayload(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submitUsb();
                }
              }}
            />
            <Button type="button" onClick={() => void submitUsb()} disabled={isBusy}>Validate USB Scan</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Manual Fallback</CardTitle>
            <CardDescription>Paste payload and validate when camera/USB isn’t available.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              placeholder="Paste scan payload"
              value={manualPayload}
              onChange={(event) => setManualPayload(event.target.value)}
            />
            <Button type="button" onClick={() => void submitManual()} disabled={isBusy}>Validate Manual Payload</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Latest Validation</CardTitle>
            <CardDescription>Immediate backend response from current scan.</CardDescription>
          </CardHeader>
          <CardContent>
            {!latestResult ? (
              <p className="text-sm text-muted-foreground">No scan validated yet.</p>
            ) : (
              <div className="space-y-2 text-sm">
                <p className="font-medium">
                  {latestResult.scan.is_valid ? 'VALID CARD' : 'INVALID CARD'} · {latestResult.scan.card_id || 'n/a'}
                </p>
                <p>{latestResult.scan.message}</p>
                <p className="text-muted-foreground">Status: {latestResult.scan.status || 'n/a'}</p>

                {latestResult.eligibility ? (
                  <div className="rounded-md border p-2 text-xs">
                    <p>Rental eligibility: {latestResult.eligibility.allowed ? 'allowed' : 'blocked'}</p>
                    <p>{latestResult.eligibility.message}</p>
                    <p>
                      Wallet: ₦{latestResult.eligibility.wallet_balance_ngn ?? 0} · Active rentals: {latestResult.eligibility.active_rentals} · Penalties: ₦{latestResult.eligibility.outstanding_penalties_ngn}
                    </p>
                    <p>Blocked account: {latestResult.eligibility.blocked_account ? 'yes' : 'no'}</p>
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Scan Activity Log</CardTitle>
            <CardDescription>Local activity + queued/offline status (latest first).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {scanLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No local scan events yet.</p>
            ) : (
              scanLogs.slice(0, 20).map((item) => (
                <div key={item.id} className="rounded-md border p-2 text-xs">
                  <div className="mb-1 flex flex-wrap gap-2">
                    <Badge variant="outline">{item.status}</Badge>
                    <Badge variant="outline">{item.channel}</Badge>
                    <Badge variant="outline">{item.source}</Badge>
                  </div>
                  <p className="font-medium">{item.payloadPreview}</p>
                  <p>{item.message}</p>
                  <p className="text-muted-foreground">{new Date(item.capturedAt).toLocaleString()} · card: {item.cardId || 'n/a'}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/dashboard/staff-office">
          <Button variant="outline">Back To Staff Office</Button>
        </Link>
        <Link href="/dashboard">
          <Button variant="outline">Back To Dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
