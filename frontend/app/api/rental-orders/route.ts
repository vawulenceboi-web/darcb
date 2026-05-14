import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';

const schema = z.object({
  deviceType: z.enum(['powerbank-10000', 'powerbank-20000']),
  quantity: z.coerce.number().min(1),
  rentalDurationDays: z.coerce.number().min(1),
  locationAddress: z.string().min(1),
  locationLatitude: z.string().optional().nullable(),
  locationLongitude: z.string().optional().nullable(),
  pickupDate: z.string().min(1),
  notes: z.string().optional().nullable(),
  paymentMethod: z.string().min(1),
});

const calculateRental = (
  deviceType: string,
  quantity: number,
  durationDays: number
) => {
  const dailyRates: Record<string, number> = {
    'powerbank-10000': 500,
    'powerbank-20000': 800,
  };

  const baseRate = dailyRates[deviceType] ?? 500;
  let discountRate = 0;

  if (durationDays >= 30) {
    discountRate = 0.2;
  } else if (durationDays >= 7) {
    discountRate = 0.1;
  }

  const subtotal = baseRate * durationDays * quantity;
  const discountAmount = Math.round(subtotal * discountRate);
  const totalAmount = subtotal - discountAmount;
  const depositAmount = deviceType === 'powerbank-20000' ? 5000 : 3000;

  return {
    requiresQuote: false,
    dailyRate: baseRate,
    subtotal,
    discount: discountAmount,
    totalAmount,
    depositAmount,
    totalWithDeposit: totalAmount + depositAmount,
  };
};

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

export async function POST(req: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = schema.parse(await req.json());
    const pricing = calculateRental(
      body.deviceType,
      body.quantity,
      body.rentalDurationDays
    );

    const order = await queryOne<{
      id: string;
      device_type: string;
      quantity: number;
      duration_days: number;
      total_amount: number | null;
      status: string;
      created_at: string;
    }>(
      `insert into rental_orders
        (user_id, device_type, quantity, duration_days, daily_rate, subtotal, discount, total_amount,
         deposit_amount, total_with_deposit, location_address, location_latitude, location_longitude,
         pickup_date, notes, payment_method)
       values
        ($1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10, $11, $12, $13,
         $14, $15, $16)
       returning id, device_type, quantity, duration_days, total_amount, status, created_at`,
      [
        session.id,
        body.deviceType,
        body.quantity,
        body.rentalDurationDays,
        pricing.dailyRate,
        pricing.subtotal,
        pricing.discount,
        pricing.totalAmount,
        pricing.depositAmount,
        pricing.totalWithDeposit,
        body.locationAddress,
        body.locationLatitude ?? null,
        body.locationLongitude ?? null,
        body.pickupDate,
        body.notes ?? null,
        body.paymentMethod,
      ]
    );

    if (!order) {
      return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
    }

    return NextResponse.json({
      order: {
        id: order.id,
        deviceType: deviceLabel(order.device_type),
        quantity: order.quantity,
        duration: order.duration_days,
        totalAmount: order.total_amount,
        status: order.status,
        createdAt: order.created_at,
        pricing,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const orders = await query<{
    id: string;
    device_type: string;
    quantity: number;
    duration_days: number;
    total_amount: number | null;
    status: string;
    location_address: string;
    pickup_date: string;
    expected_return_date: string | null;
    created_at: string;
  }>(
    `select id, device_type, quantity, duration_days, total_amount, status,
            location_address,
            pickup_date,
            (pickup_date + (duration_days || ' days')::interval)::date as expected_return_date,
            created_at
     from rental_orders
     where user_id = $1
     order by created_at desc`,
    [session.id]
  );

  return NextResponse.json({
    orders: orders.map((order: {
      id: string;
      device_type: string;
      quantity: number;
      duration_days: number;
      total_amount: number | null;
      status: string;
      location_address: string;
      pickup_date: string;
      expected_return_date: string | null;
      created_at: string;
    }) => ({
      id: order.id,
      orderId: order.id.slice(0, 8).toUpperCase(),
      deviceType: deviceLabel(order.device_type),
      quantity: order.quantity,
      duration: order.duration_days,
      totalAmount: order.total_amount,
      status: order.status,
      location: order.location_address,
      pickupDate: order.pickup_date,
      expectedReturnDate: order.expected_return_date,
      createdAt: order.created_at,
    })),
  });
}
