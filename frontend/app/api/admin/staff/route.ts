import { NextRequest, NextResponse } from 'next/server';
import { logAudit, listStaffAccounts, requireStaffAccess, isValidStaffRole } from '@/lib/staff-auth';
import { query, queryOne } from '@/lib/db';
import { toErrorResponse } from '@/app/api/_utils';

export async function GET() {
  try {
    await requireStaffAccess('staff.manage');
    const staffAccounts = await listStaffAccounts();
    return NextResponse.json({ staffAccounts });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('staff.manage');

    const body = (await req.json()) as {
      email?: string;
      role?: string;
      isActive?: boolean;
    };

    const email = (body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
    }

    if (!body.role || !isValidStaffRole(body.role)) {
      return NextResponse.json({ error: 'Valid staff role is required' }, { status: 400 });
    }

    const targetUser = await queryOne<{ id: string; email: string }>(
      'select id, email from users where lower(email) = $1',
      [email]
    );

    if (!targetUser) {
      return NextResponse.json({ error: 'User account not found for email' }, { status: 404 });
    }

    await query(
      `insert into staff_accounts (user_id, email, role, is_active, created_by)
       values ($1, $2, $3, $4, $5)
       on conflict (user_id)
       do update set
         email = excluded.email,
         role = excluded.role,
         is_active = excluded.is_active,
         updated_at = now()`,
      [
        targetUser.id,
        targetUser.email.toLowerCase(),
        body.role,
        body.isActive !== false,
        staff.userId,
      ]
    );

    const updated = await listStaffAccounts();

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'staff_role_updated',
      entityType: 'staff_account',
      entityId: targetUser.id,
      details: {
        email: targetUser.email,
        role: body.role,
        is_active: body.isActive !== false,
      },
    });

    return NextResponse.json({ staffAccounts: updated });
  } catch (error) {
    return toErrorResponse(error);
  }
}
