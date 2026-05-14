import { NextRequest, NextResponse } from 'next/server';
import { fastapiPublicRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('office.operate');

    const customerId = req.nextUrl.searchParams.get('customerId')?.trim() || '';
    if (!customerId) {
      return NextResponse.json({ error: 'customerId is required' }, { status: 400 });
    }

    const [history, penalties] = await Promise.all([
      fastapiPublicRequest(`/rentals/history/${encodeURIComponent(customerId)}`),
      fastapiPublicRequest(`/rentals/penalties/${encodeURIComponent(customerId)}`),
    ]);

    return NextResponse.json({ history, penalties });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('office.operate');

    const body = (await req.json()) as {
      action?: 'start' | 'end';
      scanPayload?: string;
      unitCode?: string;
      rentalHours?: number;
      baseFeeNgn?: number;
      lateFeePerHourNgn?: number;
      accessCardPin?: string;
      note?: string;
      rentalId?: string;
      condition?: 'good' | 'damaged' | 'lost';
      additionalFeeNgn?: number;
    };

    if (body.action === 'start') {
      const scanPayload = body.scanPayload?.trim() || '';
      const unitCode = body.unitCode?.trim() || '';
      const accessCardPin = body.accessCardPin?.trim() || '';

      if (scanPayload.length < 8 || unitCode.length < 3) {
        return NextResponse.json(
          { error: 'scanPayload and unitCode are required for rental start' },
          { status: 400 }
        );
      }
      if (!/^\d{4}$/.test(accessCardPin)) {
        return NextResponse.json({ error: 'A valid 4-digit card PIN is required for rental start' }, { status: 400 });
      }

      const rental = await fastapiPublicRequest('/rentals/start', {
        method: 'POST',
        body: JSON.stringify({
          scan_payload: scanPayload,
          power_bank_unit_code: unitCode,
          rental_hours: Math.max(1, Math.min(168, Number(body.rentalHours ?? 6))),
          base_fee_ngn: Math.max(0, Number(body.baseFeeNgn ?? 500)),
          late_fee_per_hour_ngn: Math.max(0, Number(body.lateFeePerHourNgn ?? 150)),
          access_card_pin: accessCardPin,
          scan_channel: 'manual',
          scanner_ref: 'Office Front Desk',
          note: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'office_rental_started',
        entityType: 'power_bank_rental',
        entityId: (rental as { id?: string }).id || null,
        details: {
          unit_code: unitCode,
        },
      });

      return NextResponse.json({ rental });
    }

    if (body.action === 'end') {
      const rentalId = body.rentalId?.trim() || '';
      if (!rentalId) {
        return NextResponse.json({ error: 'rentalId is required for rental return' }, { status: 400 });
      }

      const rental = await fastapiPublicRequest(`/rentals/${encodeURIComponent(rentalId)}/return`, {
        method: 'POST',
        body: JSON.stringify({
          condition: body.condition || 'good',
          note: body.note || null,
          additional_fee_ngn: Math.max(0, Number(body.additionalFeeNgn ?? 0)),
          confirmed_by: staff.email,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'office_rental_return_confirmed',
        entityType: 'power_bank_rental',
        entityId: rentalId,
        details: {
          condition: body.condition || 'good',
          additional_fee_ngn: Math.max(0, Number(body.additionalFeeNgn ?? 0)),
        },
      });

      return NextResponse.json({ rental });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
