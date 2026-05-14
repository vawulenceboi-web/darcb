import { NextRequest, NextResponse } from 'next/server';
import { fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('office.operate');

    const body = (await req.json()) as {
      payload?: string;
      scanChannel?: 'pdf417' | 'qr' | 'manual';
      scannerRef?: string;
    };

    const payload = body.payload?.trim() || '';
    if (payload.length < 8) {
      return NextResponse.json({ error: 'Scanned payload is required' }, { status: 400 });
    }

    const scan = await fastapiPublicRequest('/cards/validate', {
      method: 'POST',
      body: JSON.stringify({
        payload,
        scan_channel: body.scanChannel || 'manual',
        scanner_ref: body.scannerRef || 'Office Front Desk',
      }),
    });

    let eligibility: unknown = null;
    if ((scan as { is_valid?: boolean }).is_valid) {
      eligibility = await fastapiPublicRequest('/rentals/eligibility', {
        method: 'POST',
        body: JSON.stringify({
          scan_payload: payload,
          scan_channel: body.scanChannel || 'manual',
          scanner_ref: body.scannerRef || 'Office Front Desk',
        }),
      });
    }

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'office_card_scanned',
      entityType: 'access_card',
      entityId: (scan as { card_id?: string | null }).card_id || null,
      details: {
        scan_channel: body.scanChannel || 'manual',
        is_valid: Boolean((scan as { is_valid?: boolean }).is_valid),
      },
    });

    return NextResponse.json({ scan, eligibility });
  } catch (error) {
    return toErrorResponse(error);
  }
}
