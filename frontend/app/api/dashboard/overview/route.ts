import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { query, queryOne } from '@/lib/db';

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rentalCounts = await queryOne<{
    pending: string;
    active: string;
    completed: string;
    overdue: string;
  }>(
    `select
        count(*) filter (where status = 'pending') as pending,
        count(*) filter (where status in ('approved', 'active')) as active,
        count(*) filter (where status = 'completed') as completed,
        count(*) filter (where status = 'overdue') as overdue
     from rental_orders
     where user_id = $1`,
    [session.id]
  );

  const recent = await query<{
    id: string;
    label: string;
    status: string;
    created_at: string;
  }>(
    `select id,
            concat(device_type, ' order') as label,
            status,
            created_at
     from rental_orders
     where user_id = $1
     order by created_at desc
     limit 6`,
    [session.id]
  );

  return NextResponse.json({
    stats: {
      pendingRentals: Number(rentalCounts?.pending ?? 0),
      activeRentals: Number(rentalCounts?.active ?? 0),
      completedRentals: Number(rentalCounts?.completed ?? 0),
      overdueRentals: Number(rentalCounts?.overdue ?? 0),
    },
    recent: recent.map((item: { id: string; status: string; label: string; created_at: string }) => ({
      id: item.id,
      title: `${item.status.toUpperCase()} • ${item.label}`,
      createdAt: item.created_at,
    })),
  });
}
