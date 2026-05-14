'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import {
  Home,
  Settings,
  LogOut,
  Battery,
  ClipboardList,
  Briefcase,
  Timer,
  Smartphone,
  UserRoundPlus,
} from 'lucide-react';

interface SidebarMenuProps {
  onClose?: () => void;
}

type StaffSessionResponse = {
  staff: {
    permissions: string[];
  };
};

function canAccessAdmin(permissions: string[]) {
  return permissions.some((permission) =>
    [
      'students.verify',
      'cards.activate',
      'rentals.approve',
      'inventory.manage',
      'wallet.manage',
      'accounts.block',
      'analytics.view',
      'staff.manage',
      'audit.view',
    ].includes(permission)
  );
}

function canAccessStaffOffice(permissions: string[]) {
  return permissions.includes('office.operate') || permissions.includes('analytics.view');
}

function canAccessStaffScanner(permissions: string[]) {
  return permissions.includes('office.operate') || permissions.includes('cards.scan');
}

export function SidebarMenu({ onClose }: SidebarMenuProps) {
  const { logout, user } = useAuth();
  const router = useRouter();
  const [staffPermissions, setStaffPermissions] = useState<string[]>([]);

  useEffect(() => {
    let isMounted = true;
    const loadStaffSession = async () => {
      try {
        const res = await fetch('/api/staff/session', { cache: 'no-store' });
        if (!res.ok) {
          if (isMounted) {
            setStaffPermissions([]);
          }
          return;
        }

        const data = (await res.json()) as StaffSessionResponse;
        if (isMounted) {
          setStaffPermissions(data.staff.permissions || []);
        }
      } catch {
        if (isMounted) {
          setStaffPermissions([]);
        }
      }
    };

    void loadStaffSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const menuItems = useMemo(() => {
    const items = [
      { icon: Home, label: 'Dashboard', href: '/dashboard' },
      { icon: UserRoundPlus, label: 'Student Registration', href: '/student-registration' },
      { icon: Smartphone, label: 'PWA Center', href: '/dashboard/pwa' },
      { icon: Battery, label: 'Power Bank Rental', href: '/dashboard/rent-power-source' },
      { icon: ClipboardList, label: 'Rental Orders', href: '/dashboard/rent-power-source/orders' },
      { icon: Timer, label: 'Rental Operations', href: '/dashboard/power-bank-rentals' },
      { icon: Settings, label: 'Settings', href: '/dashboard/settings' },
    ];

    if (canAccessAdmin(staffPermissions)) {
      items.splice(2, 0, { icon: ClipboardList, label: 'Admin Control', href: '/admin' });
    }

    if (canAccessStaffOffice(staffPermissions)) {
      items.splice(3, 0, { icon: Briefcase, label: 'Staff Office', href: '/dashboard/staff-office' });
    }

    if (canAccessStaffScanner(staffPermissions)) {
      items.splice(4, 0, { icon: ClipboardList, label: 'Staff Scanner', href: '/dashboard/staff-scanner' });
    }

    return items;
  }, [staffPermissions]);

  const handleLogout = async () => {
    await logout();
    onClose?.();
    router.push('/auth/login');
  };

  return (
    <div className="fixed inset-0 top-[calc(env(safe-area-inset-top)+4rem)] z-40 border-t border-border bg-background md:hidden">
      <div className="flex flex-col h-full">
        <div className="flex-1 space-y-1 overflow-y-auto px-2 py-4">
          {menuItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className="flex items-center gap-3 px-4 py-2 text-foreground hover:bg-secondary rounded-lg transition-colors"
            >
              <item.icon className="w-5 h-5 text-primary" />
              <span className="text-sm font-medium">{item.label}</span>
            </Link>
          ))}
        </div>

        <div className="space-y-2 border-t border-border p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <div className="px-4 py-2 text-sm text-muted-foreground">
            {user?.email}
          </div>
          <Button
            onClick={handleLogout}
            variant="outline"
            className="w-full justify-start gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
