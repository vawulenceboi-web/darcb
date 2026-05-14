import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import {
  logAudit,
  requireAnyStaffAccess,
  requireStaffAccess,
  type StaffPermission,
} from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

const ACTION_PERMISSIONS: Record<string, StaffPermission> = {
  approve: 'students.verify',
  reject: 'students.verify',
  set_state: 'accounts.block',
  adjust_wallet: 'wallet.manage',
};

export async function GET(req: NextRequest) {
  try {
    await requireAnyStaffAccess(['students.verify', 'wallet.manage', 'accounts.block']);

    const status = req.nextUrl.searchParams.get('status');
    const query = status ? `?verification_status=${encodeURIComponent(status)}` : '';

    const [registrations, walletAdjustments] = await Promise.all([
      fastapiAdminRequest(`/admin/registrations${query}`),
      fastapiAdminRequest('/admin/wallet-adjustments'),
    ]);

    return NextResponse.json({ registrations, walletAdjustments });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: string;
      registrationId?: string;
      note?: string;
      state?: 'active' | 'restricted' | 'deactivated';
      deltaNgn?: number;
      reason?: string;
    };

    const action = body.action || '';
    const permission = ACTION_PERMISSIONS[action];
    if (!permission) {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }

    const staff = await requireStaffAccess(permission);

    if (!body.registrationId || body.registrationId.trim().length < 5) {
      return NextResponse.json({ error: 'registrationId is required' }, { status: 400 });
    }

    const registrationId = body.registrationId.trim();

    if (action === 'approve') {
      const registration = await fastapiAdminRequest(
        `/admin/registrations/${registrationId}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            reviewed_by: staff.email,
            note: body.note || null,
          }),
        }
      );

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'student_approved',
        entityType: 'student_registration',
        entityId: registrationId,
        details: { note: body.note || null },
      });

      return NextResponse.json({ registration });
    }

    if (action === 'reject') {
      const registration = await fastapiAdminRequest(
        `/admin/registrations/${registrationId}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({
            reviewed_by: staff.email,
            note: body.note || null,
          }),
        }
      );

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'student_rejected',
        entityType: 'student_registration',
        entityId: registrationId,
        details: { note: body.note || null },
      });

      return NextResponse.json({ registration });
    }

    if (action === 'set_state') {
      if (!body.state || !['active', 'restricted', 'deactivated'].includes(body.state)) {
        return NextResponse.json({ error: 'Invalid state' }, { status: 400 });
      }

      const registration = await fastapiAdminRequest(
        `/admin/registrations/${registrationId}/state`,
        {
          method: 'POST',
          body: JSON.stringify({
            state: body.state,
            reviewed_by: staff.email,
            note: body.note || null,
          }),
        }
      );

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'student_state_changed',
        entityType: 'student_registration',
        entityId: registrationId,
        details: {
          state: body.state,
          note: body.note || null,
        },
      });

      return NextResponse.json({ registration });
    }

    const delta = Number(body.deltaNgn ?? NaN);
    const reason = (body.reason || '').trim();
    if (!Number.isFinite(delta) || delta === 0) {
      return NextResponse.json({ error: 'deltaNgn must be a non-zero number' }, { status: 400 });
    }
    if (reason.length < 3) {
      return NextResponse.json({ error: 'reason is required' }, { status: 400 });
    }

    const wallet = await fastapiAdminRequest(`/admin/registrations/${registrationId}/wallet/adjust`, {
      method: 'POST',
      body: JSON.stringify({
        delta_ngn: Math.trunc(delta),
        reason,
        reviewed_by: staff.email,
      }),
    });

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'wallet_adjusted',
      entityType: 'student_wallet',
      entityId: registrationId,
      details: {
        delta_ngn: Math.trunc(delta),
        reason,
      },
    });

    return NextResponse.json({ wallet });
  } catch (error) {
    return toErrorResponse(error);
  }
}
