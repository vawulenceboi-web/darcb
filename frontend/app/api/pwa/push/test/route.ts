import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import {
  listActivePushSubscriptions,
  markPushDeliverySuccess,
  sendPushWithoutPayload,
} from '@/lib/pwa-push';

export async function POST() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const subscriptions = await listActivePushSubscriptions(session.id);
  if (!subscriptions.length) {
    return NextResponse.json({ error: 'No active push subscriptions found.' }, { status: 404 });
  }

  let sent = 0;
  const failures: Array<{ endpoint: string; error: string; status?: number }> = [];

  for (const subscription of subscriptions) {
    const result = await sendPushWithoutPayload(subscription.endpoint);
    if (result.ok) {
      sent += 1;
      await markPushDeliverySuccess(subscription.endpoint);
    } else {
      failures.push({
        endpoint: subscription.endpoint,
        error: result.error || 'Push failed',
        status: result.status,
      });
    }
  }

  return NextResponse.json({
    ok: failures.length === 0,
    attempted: subscriptions.length,
    sent,
    failed: failures.length,
    failures,
    note: 'Web Push test sent. iPhone notifications require Home Screen install on iOS 16.4+.',
  });
}
