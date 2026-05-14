import { NextResponse } from 'next/server';
import { fastapiAdminRequest } from '@/lib/fastapi-admin-server';
import { queryOne } from '@/lib/db';
import { requireAnyStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

type Registration = {
  id: string;
  verification_status: string;
  restricted: boolean;
  deactivated: boolean;
};

type AccessCard = {
  id: string;
  status: 'unregistered' | 'active' | 'blocked' | 'disabled' | 'lost';
};

type RentalDashboard = {
  active_rentals: number;
  overdue_rentals: number;
  inventory_total: number;
  inventory_available: number;
  inventory_rented: number;
  inventory_damaged: number;
  inventory_lost: number;
  outstanding_penalties_ngn: number;
  late_fees_collected_ngn: number;
};

export async function GET() {
  try {
    const staff = await requireAnyStaffAccess([
      'analytics.view',
      'students.verify',
      'cards.activate',
      'rentals.approve',
      'wallet.manage',
      'audit.view',
    ]);

    const [registrations, cards, rentalDashboard, localStats] = await Promise.all([
      fastapiAdminRequest<Registration[]>('/admin/registrations'),
      fastapiAdminRequest<AccessCard[]>('/admin/cards/'),
      fastapiAdminRequest<RentalDashboard>('/admin/rentals/dashboard'),
      queryOne<{
        pending_rental_approvals: string;
        rental_income_today: string;
      }>(
        `select
           (select count(*)::text from rental_orders where status = 'pending') as pending_rental_approvals,
           (select coalesce(sum(coalesce(total_with_deposit, total_amount, 0)), 0)::text from rental_orders where created_at::date = current_date and status in ('approved', 'active', 'completed')) as rental_income_today`
      ),
    ]);

    const pendingStudents = registrations.filter(
      (item: Registration) => item.verification_status === 'pending_admin_approval'
    ).length;

    const blockedAccounts = registrations.filter(
      (item: Registration) => item.restricted || item.deactivated
    ).length;

    const unregisteredCards = cards.filter((item: AccessCard) => item.status === 'unregistered').length;
    const activeCards = cards.filter((item: AccessCard) => item.status === 'active').length;

    const rentalIncome = Number(localStats?.rental_income_today ?? 0);

    return NextResponse.json({
      staff: {
        email: staff.email,
        role: staff.role,
      },
      metrics: {
        daily_income_ngn: rentalIncome,
        rental_income_ngn: rentalIncome,
        student_pending_verification: pendingStudents,
        blocked_accounts: blockedAccounts,
        cards_unregistered: unregisteredCards,
        cards_active: activeCards,
        active_rentals: rentalDashboard.active_rentals,
        overdue_rentals: rentalDashboard.overdue_rentals,
        pending_rental_approvals: Number(localStats?.pending_rental_approvals ?? 0),
        inventory_total: rentalDashboard.inventory_total,
        inventory_available: rentalDashboard.inventory_available,
        inventory_rented: rentalDashboard.inventory_rented,
        inventory_damaged: rentalDashboard.inventory_damaged,
        inventory_lost: rentalDashboard.inventory_lost,
        outstanding_penalties_ngn: rentalDashboard.outstanding_penalties_ngn,
        late_fees_collected_ngn: rentalDashboard.late_fees_collected_ngn,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
