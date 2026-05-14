import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rentalKpis = await queryOne<{
    total: string;
    active: string;
    completed: string;
    overdue: string;
  }>(
    `select
        count(*) as total,
        count(*) filter (where status in ('approved', 'active')) as active,
        count(*) filter (where status = 'completed') as completed,
        count(*) filter (where status = 'overdue') as overdue
     from rental_orders
     where user_id = $1`,
    [session.id]
  );

  const statusDistribution = await queryOne<{
    pending: string;
    approved: string;
    active: string;
    completed: string;
    overdue: string;
  }>(
    `select
        count(*) filter (where status = 'pending') as pending,
        count(*) filter (where status = 'approved') as approved,
        count(*) filter (where status = 'active') as active,
        count(*) filter (where status = 'completed') as completed,
        count(*) filter (where status = 'overdue') as overdue
     from rental_orders
     where user_id = $1`,
    [session.id]
  );

  const topZones = await query<{ location_address: string; count: string }>(
    `select location_address, count(*)::text as count
     from rental_orders
     where user_id = $1
     group by location_address
     order by count(*) desc
     limit 5`,
    [session.id]
  );

  const deviceMix = await query<{ label: string; count: string }>(
    `select
        case
          when device_type = 'powerbank-10000' then 'Power Bank (10,000 mAh)'
          when device_type = 'powerbank-20000' then 'Power Bank (20,000 mAh)'
          else device_type
        end as label,
        count(*)::text as count
     from rental_orders
     where user_id = $1
     group by device_type
     order by count(*) desc`,
    [session.id]
  );

  return NextResponse.json({
    kpis: {
      totalRentalRequests: Number(rentalKpis?.total ?? 0),
      activeRentals: Number(rentalKpis?.active ?? 0),
      completedRentals: Number(rentalKpis?.completed ?? 0),
      overdueRentals: Number(rentalKpis?.overdue ?? 0),
    },
    statusDistribution: {
      pending: Number(statusDistribution?.pending ?? 0),
      approved: Number(statusDistribution?.approved ?? 0),
      active: Number(statusDistribution?.active ?? 0),
      completed: Number(statusDistribution?.completed ?? 0),
      overdue: Number(statusDistribution?.overdue ?? 0),
    },
    topZones: topZones.map((zone) => ({
      name: zone.location_address,
      count: Number(zone.count),
    })),
    deviceMix: deviceMix.map((item) => ({
      label: item.label,
      count: Number(item.count),
    })),
  });
}
