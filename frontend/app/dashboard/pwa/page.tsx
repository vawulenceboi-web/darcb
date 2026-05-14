'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

type SubscriptionInfo = {
  endpoint: string;
  deviceLabel: string | null;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
};

function toUint8ArrayFromBase64Url(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const normalized = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function toBase64Url(value: ArrayBuffer | null) {
  if (!value) {
    return '';
  }

  const bytes = new Uint8Array(value);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function parseResponse<T>(res: Response): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (payload as { error?: string }).error || 'Request failed';
    throw new Error(message);
  }
  return payload as T;
}

export default function DashboardPwaPage() {
  const [isOnline, setIsOnline] = useState(true);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [canPromptInstall, setCanPromptInstall] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  const [notificationPermission, setNotificationPermission] = useState<'default' | 'denied' | 'granted'>('default');
  const [pushSupported, setPushSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptions, setSubscriptions] = useState<SubscriptionInfo[]>([]);

  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const iPhoneHintVisible = useMemo(() => isIos && !isStandalone, [isIos, isStandalone]);

  const refreshSubscriptionStatus = async () => {
    try {
      const data = await parseResponse<{ subscribed: boolean; subscriptions: SubscriptionInfo[] }>(
        await fetch('/api/pwa/push/subscription', { cache: 'no-store' })
      );

      setSubscribed(data.subscribed);
      setSubscriptions(data.subscriptions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load push subscription status.');
    }
  };

  useEffect(() => {
    setIsOnline(navigator.onLine);
    setNotificationPermission(typeof Notification !== 'undefined' ? Notification.permission : 'default');
    setPushSupported('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);

    const ua = navigator.userAgent || '';
    setIsIos(/iPad|iPhone|iPod/.test(ua));

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    const beforeInstallHandler = (event: Event) => {
      event.preventDefault();
      const casted = event as BeforeInstallPromptEvent;
      setInstallPromptEvent(casted);
      setCanPromptInstall(true);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', beforeInstallHandler);

    void refreshSubscriptionStatus();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', beforeInstallHandler);
    };
  }, []);

  const promptInstall = async () => {
    if (!installPromptEvent) {
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      await installPromptEvent.prompt();
      const outcome = await installPromptEvent.userChoice;
      if (outcome.outcome === 'accepted') {
        setMessage('Install prompt accepted. Darcbugs will appear like a native app.');
      } else {
        setMessage('Install prompt dismissed. You can retry anytime.');
      }
      setInstallPromptEvent(null);
      setCanPromptInstall(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to show install prompt.');
    } finally {
      setIsBusy(false);
    }
  };

  const enablePushNotifications = async () => {
    if (!pushSupported) {
      setError('Push is not supported in this browser context.');
      return;
    }

    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      if (Notification.permission !== 'granted') {
        const permission = await Notification.requestPermission();
        setNotificationPermission(permission);
        if (permission !== 'granted') {
          setError('Notification permission was not granted.');
          return;
        }
      }

      const keyResponse = await parseResponse<{ publicKey: string }>(
        await fetch('/api/pwa/push/public-key', { cache: 'no-store' })
      );

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toUint8ArrayFromBase64Url(keyResponse.publicKey),
        });
      }

      const serialized = subscription.toJSON();
      const endpoint = serialized.endpoint || subscription.endpoint;
      const p256dh = serialized.keys?.p256dh || toBase64Url(subscription.getKey('p256dh'));
      const auth = serialized.keys?.auth || toBase64Url(subscription.getKey('auth'));

      if (!endpoint || !p256dh || !auth) {
        throw new Error('Subscription keys are incomplete.');
      }

      await parseResponse<{ ok: boolean }>(
        await fetch('/api/pwa/push/subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint,
            p256dh,
            auth,
            deviceLabel: isIos ? 'iPhone Home Screen' : 'Web Browser',
          }),
        })
      );

      setNotificationPermission('granted');
      setMessage('Push notifications enabled.');
      await refreshSubscriptionStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enable push notifications.');
    } finally {
      setIsBusy(false);
    }
  };

  const disablePushNotifications = async () => {
    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const registration = await navigator.serviceWorker.ready;
      const currentSubscription = await registration.pushManager.getSubscription();
      const endpoint = currentSubscription?.endpoint || '';

      if (currentSubscription) {
        await currentSubscription.unsubscribe();
      }

      if (!endpoint) {
        throw new Error('No active browser subscription found on this device.');
      }

      await parseResponse<{ ok: boolean }>(
        await fetch('/api/pwa/push/subscription', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        })
      );

      setSubscribed(false);
      setSubscriptions([]);
      setMessage('Push notifications disabled for this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disable push notifications.');
    } finally {
      setIsBusy(false);
    }
  };

  const sendTestNotification = async () => {
    setError('');
    setMessage('');
    setIsBusy(true);

    try {
      const response = await parseResponse<{ attempted: number; sent: number; failed: number; note?: string }>(
        await fetch('/api/pwa/push/test', {
          method: 'POST',
        })
      );

      setMessage(
        `Push test sent. attempted=${response.attempted}, sent=${response.sent}, failed=${response.failed}. ${response.note || ''}`
      );
      await refreshSubscriptionStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send test push notification.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-2 pb-8 pt-2 sm:px-0">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground sm:text-3xl">PWA Control Center</h1>
        <p className="text-sm text-muted-foreground">
          Install Darcbugs, enable push notifications, and verify offline-ready behavior for a native app feel.
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant={isOnline ? 'default' : 'destructive'}>{isOnline ? 'online' : 'offline'}</Badge>
          <Badge variant="outline">display: {isStandalone ? 'standalone' : 'browser-tab'}</Badge>
          <Badge variant="outline">notifications: {notificationPermission}</Badge>
          <Badge variant="outline">push: {subscribed ? 'subscribed' : 'not subscribed'}</Badge>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : null}

      {message ? (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Install App</CardTitle>
            <CardDescription>Make Darcbugs launch like a native app with full-screen mode.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              Status: <strong>{isStandalone ? 'Installed / standalone mode active' : 'Not installed yet'}</strong>
            </p>

            {canPromptInstall ? (
              <Button type="button" onClick={() => void promptInstall()} disabled={isBusy || isStandalone}>
                Install Darcbugs
              </Button>
            ) : (
              <p className="text-muted-foreground">
                Install prompt is unavailable in this browser. Use platform menu options.
              </p>
            )}

            {iPhoneHintVisible ? (
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-medium">iPhone Safari Add to Home Screen:</p>
                <p>1. Open Darcbugs in Safari.</p>
                <p>2. Tap Share.</p>
                <p>3. Tap <strong>Add to Home Screen</strong>.</p>
                <p>4. Open the Home Screen app, then enable notifications here.</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Push Notifications</CardTitle>
            <CardDescription>Enable account/rental alerts with Web Push.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {!pushSupported ? (
              <p className="text-muted-foreground">Push API is unavailable in this context.</p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => void enablePushNotifications()}
                disabled={isBusy || !pushSupported || notificationPermission === 'denied'}
              >
                Enable Push
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void disablePushNotifications()}
                disabled={isBusy || !pushSupported}
              >
                Disable Push
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void sendTestNotification()}
                disabled={isBusy || !pushSupported || !subscribed || !isOnline}
              >
                Send Test Push
              </Button>
            </div>

            {notificationPermission === 'denied' ? (
              <p className="text-xs text-destructive">
                Notifications are blocked. Allow notifications in browser/system settings, then retry.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registered Devices</CardTitle>
          <CardDescription>Active push subscriptions saved for your account.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {subscriptions.length === 0 ? (
            <p className="text-muted-foreground">No active push subscription records yet.</p>
          ) : (
            subscriptions.map((item) => (
              <div key={item.endpoint} className="rounded-md border p-3 text-xs">
                <p><strong>Device:</strong> {item.deviceLabel || 'Web Browser'}</p>
                <p><strong>Endpoint:</strong> {item.endpoint.slice(0, 72)}...</p>
                <p><strong>Last success:</strong> {item.lastSuccessAt ? new Date(item.lastSuccessAt).toLocaleString() : 'never'}</p>
                <p><strong>Last failure:</strong> {item.lastFailureAt ? new Date(item.lastFailureAt).toLocaleString() : 'none'}</p>
                <p><strong>Last error:</strong> {item.lastError || 'none'}</p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Link href="/dashboard">
          <Button variant="outline">Back To Dashboard</Button>
        </Link>
      </div>
    </div>
  );
}
