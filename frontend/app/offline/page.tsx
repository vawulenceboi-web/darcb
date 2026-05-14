import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Offline Mode</p>
        <h1 className="mt-3 text-2xl font-bold text-foreground">You are offline</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Darcbugs cached pages are still available. Reconnect to sync new requests and notifications.
        </p>
        <div className="mt-5 flex justify-center">
          <Link href="/dashboard">
            <Button>Back to Dashboard</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
