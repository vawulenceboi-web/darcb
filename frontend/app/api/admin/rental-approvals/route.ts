import { NextRequest, NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import { logAudit, requireStaffAccess } from '@/lib/staff-auth';
import { query, queryOne } from '@/lib/db';
import { toErrorResponse } from '@/app/api/_utils';

const allowedStatuses = new Set(['pending', 'approved', 'active', 'completed', 'rejected']);

export async function GET(req: NextRequest) {
  try {
    await requireStaffAccess('rentals.approve');

    const status = req.nextUrl.searchParams.get('status');
    const values: Array<string | number | boolean | null> = [];
    let where = '';

    if (status && allowedStatuses.has(status)) {
      where = 'where ro.status = $1';
      values.push(status);
    }

    const orders = await query<{
      id: string;
      user_id: string;
      email: string;
      device_type: string;
      quantity: number;
      duration_days: number;
      total_with_deposit: number | null;
      total_amount: number | null;
      status: string;
      location_address: string;
      pickup_date: string;
      payment_method: string;
      created_at: string;
      updated_at: string;
    }>(
      `select ro.id,
              ro.user_id,
              u.email,
              ro.device_type,
              ro.quantity,
              ro.duration_days,
              ro.total_with_deposit,
              ro.total_amount,
              ro.status,
              ro.location_address,
              ro.pickup_date,
              ro.payment_method,
              ro.created_at,
              ro.updated_at
       from rental_orders ro
       join users u on u.id = ro.user_id
       ${where}
       order by ro.created_at desc
       limit 200`,
      values
    );

    const stats = await queryOne<{
      pending: string;
      approved: string;
      active: string;
      completed: string;
      rejected: string;
    }>(
      `select
         count(*) filter (where status = 'pending')::text as pending,
         count(*) filter (where status = 'approved')::text as approved,
         count(*) filter (where status = 'active')::text as active,
         count(*) filter (where status = 'completed')::text as completed,
         count(*) filter (where status = 'rejected')::text as rejected
       from rental_orders`
    );

    const rentalDashboard = await fastapiAdminRequest('/admin/rentals/dashboard');

    return NextResponse.json({
      orders,
      stats: {
        pending: Number(stats?.pending ?? 0),
        approved: Number(stats?.approved ?? 0),
        active: Number(stats?.active ?? 0),
        completed: Number(stats?.completed ?? 0),
        rejected: Number(stats?.rejected ?? 0),
      },
      fastapiDashboard: rentalDashboard,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const staff = await requireStaffAccess('rentals.approve');
    const body = (await req.json()) as {
      orderId?: string;
      status?: 'approved' | 'active' | 'completed' | 'rejected';
      note?: string;
    };

    if (!body.orderId || body.orderId.trim().length < 5) {
      return NextResponse.json({ error: 'orderId is required' }, { status: 400 });
    }

    if (!body.status || !['approved', 'active', 'completed', 'rejected'].includes(body.status)) {
      return NextResponse.json({ error: 'status is required' }, { status: 400 });
    }

    const order = await queryOne<{
      id: string;
      status: string;
      updated_at: string;
    }>(
      `update rental_orders
       set status = $1,
           updated_at = now()
       where id = $2
       returning id, status, updated_at`,
      [body.status, body.orderId.trim()]
    );

    if (!order) {
      return NextResponse.json({ error: 'Rental order not found' }, { status: 404 });
    }

    await logAudit({
      actorUserId: staff.userId,
      actorEmail: staff.email,
      action: 'rental_order_status_changed',
      entityType: 'rental_order',
      entityId: body.orderId.trim(),
      details: {
        status: body.status,
        note: body.note || null,
      },
    });

    return NextResponse.json({ order });
  } catch (error) {
    return toErrorResponse(error);
  }
}
