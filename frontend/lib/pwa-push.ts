import { createPrivateKey } from 'crypto';
import { SignJWT } from 'jose';
import { query } from '@/lib/db';

export type PushSubscriptionRecord = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
  user_agent: string | null;
  device_label: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_error: string | null;
};

export type PushSubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
  deviceLabel?: string | null;
};

let pushTablesEnsured = false;

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const remainder = normalized.length % 4;
  const padded = remainder === 0 ? normalized : `${normalized}${'='.repeat(4 - remainder)}`;
  return Buffer.from(padded, 'base64');
}

function getPushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || '';
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:ops@darcbugs.com';

  if (!publicKey || !privateKey) {
    throw new Error('Push notifications are not configured (missing VAPID keys).');
  }

  return {
    publicKey,
    privateKey,
    subject,
  };
}

function getVapidPrivateKeyObject(publicKey: string, privateKey: string) {
  const publicKeyRaw = decodeBase64Url(publicKey);
  if (publicKeyRaw.length !== 65 || publicKeyRaw[0] !== 4) {
    throw new Error('Invalid VAPID public key format.');
  }

  const privateKeyRaw = decodeBase64Url(privateKey);
  if (privateKeyRaw.length !== 32) {
    throw new Error('Invalid VAPID private key format.');
  }

  const x = publicKeyRaw.subarray(1, 33).toString('base64url');
  const y = publicKeyRaw.subarray(33, 65).toString('base64url');
  const d = privateKeyRaw.toString('base64url');

  return createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
    },
    format: 'jwk',
  });
}

async function createVapidToken(audienceOrigin: string): Promise<{ token: string; publicKey: string }> {
  const config = getPushConfig();
  const privateKeyObject = getVapidPrivateKeyObject(config.publicKey, config.privateKey);
  const expiration = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const token = await new SignJWT({
    aud: audienceOrigin,
    exp: expiration,
    sub: config.subject,
  })
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
    .sign(privateKeyObject);

  return {
    token,
    publicKey: config.publicKey,
  };
}

export async function ensurePushTables() {
  if (pushTablesEnsured) {
    return;
  }

  await query(`
    create table if not exists web_push_subscriptions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references users(id) on delete cascade,
      endpoint text not null unique,
      p256dh_key text not null,
      auth_key text not null,
      user_agent text,
      device_label text,
      is_active boolean not null default true,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      last_success_at timestamptz,
      last_failure_at timestamptz,
      last_error text
    )
  `);
  await query('create index if not exists web_push_subscriptions_user_idx on web_push_subscriptions(user_id)');
  pushTablesEnsured = true;
}

export async function upsertPushSubscription(userId: string, subscription: PushSubscriptionInput) {
  await ensurePushTables();

  await query(
    `insert into web_push_subscriptions
      (user_id, endpoint, p256dh_key, auth_key, user_agent, device_label, is_active, updated_at, last_error)
     values
      ($1, $2, $3, $4, $5, $6, true, now(), null)
     on conflict (endpoint) do update set
      user_id = excluded.user_id,
      p256dh_key = excluded.p256dh_key,
      auth_key = excluded.auth_key,
      user_agent = excluded.user_agent,
      device_label = excluded.device_label,
      is_active = true,
      updated_at = now(),
      last_error = null`,
    [
      userId,
      subscription.endpoint,
      subscription.p256dh,
      subscription.auth,
      subscription.userAgent || null,
      subscription.deviceLabel || null,
    ]
  );
}

export async function deactivatePushSubscription(userId: string, endpoint: string) {
  await ensurePushTables();

  await query(
    `update web_push_subscriptions
     set is_active = false, updated_at = now()
     where user_id = $1 and endpoint = $2`,
    [userId, endpoint]
  );
}

export async function deactivateAllPushSubscriptions(userId: string) {
  await ensurePushTables();

  await query(
    `update web_push_subscriptions
     set is_active = false, updated_at = now()
     where user_id = $1`,
    [userId]
  );
}

export async function listActivePushSubscriptions(userId: string) {
  await ensurePushTables();

  return query<PushSubscriptionRecord>(
    `select id, user_id, endpoint, p256dh_key, auth_key, user_agent, device_label,
            is_active, created_at, updated_at, last_success_at, last_failure_at, last_error
     from web_push_subscriptions
     where user_id = $1 and is_active = true
     order by updated_at desc`,
    [userId]
  );
}

export async function markPushDeliverySuccess(endpoint: string) {
  await ensurePushTables();

  await query(
    `update web_push_subscriptions
     set last_success_at = now(), updated_at = now(), last_error = null
     where endpoint = $1`,
    [endpoint]
  );
}

export async function markPushDeliveryFailure(endpoint: string, errorMessage: string, deactivate = false) {
  await ensurePushTables();

  await query(
    `update web_push_subscriptions
     set last_failure_at = now(), updated_at = now(), last_error = $2,
         is_active = case when $3 then false else is_active end
     where endpoint = $1`,
    [endpoint, errorMessage, deactivate]
  );
}

export function getPublicPushKey() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
  if (!publicKey) {
    throw new Error('VAPID public key is not configured.');
  }
  return publicKey;
}

export async function sendPushWithoutPayload(endpoint: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  let vapid: { token: string; publicKey: string };
  try {
    const audience = new URL(endpoint).origin;
    vapid = await createVapidToken(audience);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to build VAPID token.',
    };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        TTL: '60',
        Urgency: 'normal',
        Authorization: `WebPush ${vapid.token}`,
        'Crypto-Key': `p256ecdsa=${vapid.publicKey}`,
      },
    });

    if (response.ok || response.status === 201 || response.status === 202) {
      return { ok: true, status: response.status };
    }

    const deactivate = response.status === 404 || response.status === 410;
    const text = await response.text().catch(() => 'Push request failed');
    await markPushDeliveryFailure(endpoint, text.slice(0, 400), deactivate);
    return { ok: false, status: response.status, error: text };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Push request failed.';
    await markPushDeliveryFailure(endpoint, reason, false);
    return {
      ok: false,
      error: reason,
    };
  }
}
