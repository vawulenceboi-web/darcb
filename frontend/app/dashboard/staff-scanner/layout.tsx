import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { canAny, getStaffSession } from '@/lib/staff-auth';

export default async function StaffScannerLayout({ children }: { children: ReactNode }) {
  const staff = await getStaffSession();
  if (!staff || !staff.isActive) {
    redirect('/auth/login');
  }

  const allowed = canAny(staff, ['office.operate', 'cards.scan']);
  if (!allowed) {
    redirect('/dashboard');
  }

  return <>{children}</>;
}
