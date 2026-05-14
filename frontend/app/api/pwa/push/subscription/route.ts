import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth';
import {
  deactivateAllPushSubscriptions,
  deactivatePushSubscription,
  listActivePushSubscriptions,
  upsertPushSubscription,
} from '@/lib/pwa-push';

const subscriptionSchema = z.object({
  endpoint: z.string().url(),
  p256dh: z.string().min(10),
  auth: z.string().min(6),
  deviceLabel: z.string().max(140).optional().nullable(),
});

const deleteSchema = z.object({
  endpoint: z.string().url().optional().nullable(),
  all: z.boolean().optional(),
});

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const subscriptions = await listActivePushSubscriptions(session.id);
  return NextResponse.json({
    subscribed: subscriptions.length > 0,
    subscriptions: subscriptions.map((item) => ({
      endpoint: item.endpoint,
      deviceLabel: item.device_label,
      userAgent: item.user_agent,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      lastSuccessAt: item.last_success_at,
      lastFailureAt: item.last_failure_at,
      lastError: item.last_error,
    })),
  });
}

export async function POST(req: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = subscriptionSchema.parse(await req.json());
    const userAgent = req.headers.get('user-agent');

    await upsertPushSubscription(session.id, {
      endpoint: body.endpoint,
      p256dh: body.p256dh,
      auth: body.auth,
      deviceLabel: body.deviceLabel ?? null,
      userAgent,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid subscription payload' }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save subscription' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const parsed = deleteSchema.parse(await req.json().catch(() => ({})));

    if (parsed.all) {
      await deactivateAllPushSubscriptions(session.id);
    } else if (parsed.endpoint) {
      await deactivatePushSubscription(session.id, parsed.endpoint);
    } else {
      return NextResponse.json({ error: 'endpoint is required unless all=true' }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid unsubscribe payload' }, { status: 400 });
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to remove subscription' },
      { status: 500 }
    );
  }
}
