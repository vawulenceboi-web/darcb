import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { queryOne } from '@/lib/db';

const deviceLabel = (deviceType: string) => {
  switch (deviceType) {
    case 'powerbank-10000':
      return 'Power Bank (10,000 mAh)';
    case 'powerbank-20000':
      return 'Power Bank (20,000 mAh)';
    default:
      return deviceType;
  }
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const order = await queryOne<{
    id: string;
    device_type: string;
    quantity: number;
    duration_days: number;
    daily_rate: number | null;
    subtotal: number | null;
    discount: number | null;
    total_amount: number | null;
    deposit_amount: number | null;
    total_with_deposit: number | null;
    status: string;
    payment_method: string;
    location_address: string;
    pickup_date: string;
    notes: string | null;
    created_at: string;
  }>(
    `select id, device_type, quantity, duration_days, daily_rate, subtotal, discount,
            total_amount, deposit_amount, total_with_deposit, status, payment_method,
            location_address, pickup_date, notes, created_at
     from rental_orders
     where id = $1 and user_id = $2`,
    [id, session.id]
  );

  if (!order) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  return NextResponse.json({
    order: {
      id: order.id,
      orderId: order.id.slice(0, 8).toUpperCase(),
      deviceType: deviceLabel(order.device_type),
      quantity: order.quantity,
      duration: order.duration_days,
      dailyRate: order.daily_rate,
      subtotal: order.subtotal,
      discount: order.discount,
      totalAmount: order.total_amount,
      depositAmount: order.deposit_amount,
      totalWithDeposit: order.total_with_deposit,
      status: order.status,
      paymentMethod: order.payment_method,
      location: order.location_address,
      pickupDate: order.pickup_date,
      notes: order.notes,
      createdAt: order.created_at,
    },
  });
}
