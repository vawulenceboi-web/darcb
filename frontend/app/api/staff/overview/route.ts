import { NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import { queryOne } from '@/lib/db';
import { requireStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

type RentalDashboard = {
  active_rentals: number;
  overdue_rentals: number;
  inventory_available: number;
};

type RegistrationRow = {
  id: string;
};

async function ensureOfficeCashPaymentsTable() {
  await queryOne(
    `create table if not exists office_cash_payments (
      id text primary key,
      customer_id text not null,
      amount_ngn integer not null check (amount_ngn > 0),
      purpose text not null,
      payment_channel text not null default 'cash',
      recorded_by_user_id uuid,
      recorded_by_email text not null,
      note text,
      created_at timestamptz not null default now()
    )`
  );

  await queryOne('create index if not exists office_cash_payments_customer_idx on office_cash_payments(customer_id)');
  await queryOne('create index if not exists office_cash_payments_created_idx on office_cash_payments(created_at desc)');
}

export async function GET() {
  try {
    const staff = await requireStaffAccess('office.operate');
    await ensureOfficeCashPaymentsTable();

    const [rentalDashboard, pendingRegistrations, summary] = await Promise.all([
      fastapiAdminRequest<RentalDashboard>('/admin/rentals/dashboard'),
      fastapiAdminRequest<RegistrationRow[]>('/admin/registrations?verification_status=pending_admin_approval'),
      queryOne<{
        pending_rental_orders: string;
        cash_collected_today_ngn: string;
        cash_transactions_today: string;
      }>(
        `select
          (select count(*)::text from rental_orders where status = 'pending') as pending_rental_orders,
          (select coalesce(sum(amount_ngn), 0)::text from office_cash_payments where created_at::date = current_date) as cash_collected_today_ngn,
          (select count(*)::text from office_cash_payments where created_at::date = current_date) as cash_transactions_today`
      ),
    ]);

    return NextResponse.json({
      staff: {
        email: staff.email,
        role: staff.role,
      },
      metrics: {
        active_rentals: rentalDashboard.active_rentals,
        overdue_rentals: rentalDashboard.overdue_rentals,
        inventory_available: rentalDashboard.inventory_available,
        pending_verifications: pendingRegistrations.length,
        pending_rental_orders: Number(summary?.pending_rental_orders ?? 0),
        cash_collected_today_ngn: Number(summary?.cash_collected_today_ngn ?? 0),
        cash_transactions_today: Number(summary?.cash_transactions_today ?? 0),
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
