import 'server-only';

import { getSessionUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';

export type StaffRole =
  | 'super_admin'
  | 'verifier'
  | 'card_manager'
  | 'rental_manager'
  | 'wallet_manager'
  | 'analyst'
  | 'support';

export type StaffPermission =
  | 'students.verify'
  | 'cards.activate'
  | 'cards.scan'
  | 'rentals.approve'
  | 'inventory.manage'
  | 'wallet.manage'
  | 'accounts.block'
  | 'analytics.view'
  | 'office.operate'
  | 'staff.manage'
  | 'audit.view';

export type StaffSession = {
  userId: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
};

export class StaffAuthError extends Error {
  status: number;

  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

type StaffRow = {
  user_id: string;
  email: string;
  role: string;
  is_active: boolean;
};

const validRoles = new Set<StaffRole>([
  'super_admin',
  'verifier',
  'card_manager',
  'rental_manager',
  'wallet_manager',
  'analyst',
  'support',
]);

const rolePermissions: Record<StaffRole, StaffPermission[]> = {
  super_admin: [
    'students.verify',
    'cards.activate',
    'cards.scan',
    'rentals.approve',
    'inventory.manage',
    'wallet.manage',
    'accounts.block',
    'analytics.view',
    'office.operate',
    'staff.manage',
    'audit.view',
  ],
  verifier: ['students.verify', 'accounts.block', 'analytics.view', 'office.operate', 'audit.view'],
  card_manager: ['cards.activate', 'cards.scan', 'analytics.view', 'office.operate'],
  rental_manager: ['rentals.approve', 'inventory.manage', 'analytics.view', 'office.operate'],
  wallet_manager: ['wallet.manage', 'analytics.view', 'office.operate', 'audit.view'],
  analyst: ['analytics.view', 'audit.view'],
  support: ['cards.scan', 'analytics.view', 'office.operate'],
};

let schemaEnsured = false;

function parseBootstrapAccounts() {
  const raw = process.env.STAFF_BOOTSTRAP_ACCOUNTS || '';
  const map = new Map<string, StaffRole>();

  for (const segment of raw.split(',')) {
    const item = segment.trim();
    if (!item) {
      continue;
    }

    const [emailRaw, roleRaw] = item.split(':').map((part) => part.trim());
    if (!emailRaw || !roleRaw) {
      continue;
    }

    const email = emailRaw.toLowerCase();
    if (!validRoles.has(roleRaw as StaffRole)) {
      continue;
    }
    map.set(email, roleRaw as StaffRole);
  }

  return map;
}

async function ensureStaffSchema() {
  if (schemaEnsured) {
    return;
  }

  await query(
    `create table if not exists staff_accounts (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null unique references users(id) on delete cascade,
      email text not null unique,
      role text not null,
      is_active boolean not null default true,
      created_by uuid references users(id) on delete set null,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`
  );

  await query(
    `create table if not exists admin_audit_logs (
      id uuid primary key default gen_random_uuid(),
      actor_user_id uuid references users(id) on delete set null,
      actor_email text not null,
      action text not null,
      entity_type text not null,
      entity_id text,
      details text,
      created_at timestamptz not null default now()
    )`
  );

  await query('create index if not exists staff_accounts_role_idx on staff_accounts(role)');
  await query('create index if not exists admin_audit_logs_created_idx on admin_audit_logs(created_at desc)');

  schemaEnsured = true;
}

async function maybeBootstrapStaffAccount(args: { userId: string; email: string }) {
  const bootstrap = parseBootstrapAccounts();
  const role = bootstrap.get(args.email.toLowerCase());
  if (!role) {
    return;
  }

  await query(
    `insert into staff_accounts (user_id, email, role, is_active)
     values ($1, $2, $3, true)
     on conflict (user_id)
     do update set email = excluded.email, role = excluded.role, is_active = true, updated_at = now()`,
    [args.userId, args.email.toLowerCase(), role]
  );
}

function toStaffRole(rawRole: string): StaffRole | null {
  if (!validRoles.has(rawRole as StaffRole)) {
    return null;
  }
  return rawRole as StaffRole;
}

export function isValidStaffRole(role: string): role is StaffRole {
  return validRoles.has(role as StaffRole);
}

export function can(staff: StaffSession, permission: StaffPermission) {
  return rolePermissions[staff.role].includes(permission);
}

export function canAny(staff: StaffSession, permissions: StaffPermission[]) {
  return permissions.some((permission) => can(staff, permission));
}

export async function getStaffSession(): Promise<StaffSession | null> {
  const session = await getSessionUser();
  if (!session?.id || !session.email) {
    return null;
  }

  const authUser = await queryOne<{ id: string; email: string; verified: boolean }>(
    'select id, email, verified from users where id = $1',
    [session.id]
  );

  if (!authUser || !authUser.verified) {
    return null;
  }

  await ensureStaffSchema();

  let staff = await queryOne<StaffRow>(
    'select user_id, email, role, is_active from staff_accounts where user_id = $1',
    [authUser.id]
  );

  if (!staff) {
    await maybeBootstrapStaffAccount({
      userId: authUser.id,
      email: authUser.email,
    });

    staff = await queryOne<StaffRow>(
      'select user_id, email, role, is_active from staff_accounts where user_id = $1',
      [authUser.id]
    );
  }

  if (!staff) {
    return null;
  }

  const role = toStaffRole(staff.role);
  if (!role) {
    return null;
  }

  return {
    userId: staff.user_id,
    email: staff.email,
    role,
    isActive: staff.is_active,
  };
}

export async function requireStaffAccess(permission?: StaffPermission) {
  const staff = await getStaffSession();
  if (!staff) {
    throw new StaffAuthError('Unauthorized', 401);
  }
  if (!staff.isActive) {
    throw new StaffAuthError('Staff account is disabled', 403);
  }
  if (permission && !can(staff, permission)) {
    throw new StaffAuthError('Insufficient role permission', 403);
  }
  return staff;
}

export async function requireAnyStaffAccess(permissions: StaffPermission[]) {
  const staff = await getStaffSession();
  if (!staff) {
    throw new StaffAuthError('Unauthorized', 401);
  }
  if (!staff.isActive) {
    throw new StaffAuthError('Staff account is disabled', 403);
  }
  if (!canAny(staff, permissions)) {
    throw new StaffAuthError('Insufficient role permission', 403);
  }
  return staff;
}

export async function logAudit(args: {
  actorUserId: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}) {
  await ensureStaffSchema();
  await query(
    `insert into admin_audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      args.actorUserId,
      args.actorEmail,
      args.action,
      args.entityType,
      args.entityId || null,
      args.details ? JSON.stringify(args.details) : null,
    ]
  );
}

export async function listStaffAccounts() {
  await ensureStaffSchema();
  return query<{
    id: string;
    user_id: string;
    email: string;
    role: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }>(
    `select id, user_id, email, role, is_active, created_at, updated_at
     from staff_accounts
     order by created_at asc`
  );
}

export async function listAuditLogs(limit: number) {
  await ensureStaffSchema();
  return query<{
    id: string;
    actor_user_id: string | null;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details: string | null;
    created_at: string;
  }>(
    `select id, actor_user_id, actor_email, action, entity_type, entity_id, details, created_at
     from admin_audit_logs
     order by created_at desc
     limit $1`,
    [Math.max(1, Math.min(limit, 500))]
  );
}
