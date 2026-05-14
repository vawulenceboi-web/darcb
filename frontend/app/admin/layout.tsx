import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { canAny, getStaffSession } from '@/lib/staff-auth';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const staff = await getStaffSession();
  if (!staff || !staff.isActive) {
    redirect('/auth/login');
  }

  const allowed = canAny(staff, [
    'students.verify',
    'cards.activate',
    'rentals.approve',
    'inventory.manage',
    'wallet.manage',
    'accounts.block',
    'analytics.view',
    'staff.manage',
    'audit.view',
  ]);
  if (!allowed) {
    redirect('/dashboard');
  }

  return <>{children}</>;
}
