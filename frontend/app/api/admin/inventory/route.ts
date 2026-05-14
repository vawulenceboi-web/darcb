import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('inventory.manage');
    const status = req.nextUrl.searchParams.get('status');
    const query = status ? `?status_filter=${encodeURIComponent(status)}` : '';

    const [units, dashboard] = await Promise.all([
      fastapiAdminRequest(`/admin/rentals/inventory${query}`),
      fastapiAdminRequest('/admin/rentals/dashboard'),
    ]);

    return NextResponse.json({ units, dashboard });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('inventory.manage');

    const body = (await req.json()) as {
      action?: string;
      unitCode?: string;
      modelName?: string;
      capacityMah?: number;
      batteryHealthPercent?: number;
      status?: 'available' | 'rented' | 'damaged' | 'lost' | 'maintenance';
      note?: string;
    };

    if (body.action === 'create') {
      if (!body.unitCode || !body.modelName || !body.capacityMah) {
        return NextResponse.json(
          { error: 'unitCode, modelName and capacityMah are required' },
          { status: 400 }
        );
      }

      const unit = await fastapiAdminRequest('/admin/rentals/inventory', {
        method: 'POST',
        body: JSON.stringify({
          unit_code: body.unitCode,
          model_name: body.modelName,
          capacity_mah: Math.max(1000, Math.trunc(body.capacityMah)),
          battery_health_percent: Math.max(0, Math.min(100, Math.trunc(body.batteryHealthPercent ?? 100))),
          status: body.status || 'available',
          notes: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'inventory_unit_created',
        entityType: 'power_bank_unit',
        entityId: body.unitCode,
        details: {
          model_name: body.modelName,
          capacity_mah: body.capacityMah,
        },
      });

      return NextResponse.json({ unit });
    }

    if (body.action === 'status') {
      if (!body.unitCode || !body.status) {
        return NextResponse.json({ error: 'unitCode and status are required' }, { status: 400 });
      }

      const unit = await fastapiAdminRequest(`/admin/rentals/inventory/${encodeURIComponent(body.unitCode)}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: body.status,
          notes: body.note || null,
        }),
      });

      await logAudit({
        actorUserId: staff.userId,
        actorEmail: staff.email,
        action: 'inventory_status_changed',
        entityType: 'power_bank_unit',
        entityId: body.unitCode,
        details: {
          status: body.status,
          note: body.note || null,
        },
      });

      return NextResponse.json({ unit });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
