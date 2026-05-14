import { NextResponse } from 'next/server';
import { can, requireAnyStaffAccess } from '@/lib/staff-auth';
import { toErrorResponse } from '@/app/api/_utils';

const permissions = [
  'office.operate',
  'students.verify',
  'cards.scan',
  'rentals.approve',
  'wallet.manage',
  'analytics.view',
  'audit.view',
] as const;

export async function GET() {
  try {
    const staff = await requireAnyStaffAccess(['office.operate', 'analytics.view']);

    return NextResponse.json({
      staff: {
        userId: staff.userId,
        email: staff.email,
        role: staff.role,
        isActive: staff.isActive,
        permissions: permissions.filter((permission) => can(staff, permission)),
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
