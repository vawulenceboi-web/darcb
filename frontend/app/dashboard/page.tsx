'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  ArrowRight,
  ClipboardList,
  Battery,
  Clock3,
  CheckCircle2,
  UserRoundPlus,
} from 'lucide-react';

type StaffSessionResponse = {
  staff: {
    permissions: string[];
  };
};

type OverviewResponse = {
  stats: {
    pendingRentals: number;
    activeRentals: number;
    completedRentals: number;
    overdueRentals: number;
  };
  recent: Array<{ id: string; title: string; createdAt: string }>;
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

export default function DashboardPage() {
  const { user } = useAuth();
  const [statsData, setStatsData] = useState<OverviewResponse['stats']>({
    pendingRentals: 0,
    activeRentals: 0,
    completedRentals: 0,
    overdueRentals: 0,
  });
  const [recentActivity, setRecentActivity] = useState<OverviewResponse['recent']>([]);
  const [staffPermissions, setStaffPermissions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadOverview = async () => {
      setIsLoading(true);
      setError('');
      try {
        const res = await fetch('/api/dashboard/overview');
        const data = (await res.json()) as OverviewResponse | { error?: string };
        if (!res.ok) {
          throw new Error((data as { error?: string }).error || 'Failed to load dashboard');
        }

        setStatsData((data as OverviewResponse).stats);
        setRecentActivity((data as OverviewResponse).recent);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      } finally {
        setIsLoading(false);
      }
    };

    void loadOverview();
  }, []);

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

  const stats = [
    {
      icon: ClipboardList,
      label: 'Pending Rental Requests',
      href: '/dashboard/rent-power-source/orders',
      value: statsData.pendingRentals.toString(),
      color: 'bg-blue-100',
      iconColor: 'text-blue-700',
    },
    {
      icon: Battery,
      label: 'Active Rental Operations',
      href: '/dashboard/power-bank-rentals',
      value: statsData.activeRentals.toString(),
      color: 'bg-emerald-100',
      iconColor: 'text-emerald-700',
    },
    {
      icon: CheckCircle2,
      label: 'Completed Rentals',
      href: '/dashboard/rent-power-source/orders',
      value: statsData.completedRentals.toString(),
      color: 'bg-amber-100',
      iconColor: 'text-amber-700',
    },
    {
      icon: Clock3,
      label: 'Overdue Rentals',
      href: '/dashboard/power-bank-rentals',
      value: statsData.overdueRentals.toString(),
      color: 'bg-purple-100',
      iconColor: 'text-purple-700',
    },
  ];

  const quickLinks = useMemo(() => {
    const links: Array<{ label: string; href: string }> = [
      { label: 'Student Registration', href: '/student-registration' },
      { label: 'Power Bank Rental', href: '/dashboard/rent-power-source' },
      { label: 'Rental Orders', href: '/dashboard/rent-power-source/orders' },
      { label: 'Rental Operations', href: '/dashboard/power-bank-rentals' },
      { label: 'PWA Center', href: '/dashboard/pwa' },
    ];

    if (canAccessAdmin(staffPermissions)) {
      links.unshift({ label: 'Admin Control Center', href: '/admin' });
    }
    if (canAccessStaffOffice(staffPermissions)) {
      links.splice(1, 0, { label: 'Staff Office', href: '/dashboard/staff-office' });
    }
    if (canAccessStaffScanner(staffPermissions)) {
      links.splice(2, 0, { label: 'Staff Scanner', href: '/dashboard/staff-scanner' });
    }

    return links;
  }, [staffPermissions]);

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-foreground text-balance sm:text-3xl">
          Welcome back, {user?.email.split('@')[0]}!
        </h1>
        <p className="text-muted-foreground">
          Here&apos;s an overview of your power bank rental activity.
        </p>
      </div>

      <Card className="border-primary/20 bg-gradient-to-r from-primary/5 to-background p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">First time here?</p>
            <p className="text-xs text-muted-foreground">
              Complete student verification once, collect your physical access card, and start daily power bank rentals.
            </p>
          </div>
          <Link href="/student-registration">
            <Button size="sm" className="w-full sm:w-auto gap-2">
              <UserRoundPlus className="h-4 w-4" /> Register Student Profile
            </Button>
          </Link>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat, index) => (
          <Link key={index} href={stat.href}>
            <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full">
              <div className="p-6 space-y-4">
                <div className={`w-12 h-12 rounded-lg ${stat.color} flex items-center justify-center`}>
                  <stat.icon className={`w-6 h-6 ${stat.iconColor}`} />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold text-foreground">
                    {stat.value}
                  </p>
                </div>
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 p-6 space-y-4">
          <h2 className="text-xl font-bold text-foreground">Recent Activity</h2>
          <div className="space-y-3">
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading activity...</p>
            ) : error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : recentActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent activity yet.</p>
            ) : (
              recentActivity.map((activity) => (
                <div
                  key={activity.id}
                  className="flex items-center justify-between py-2 border-b border-border last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-primary" />
                    <p className="text-sm text-foreground">{activity.title}</p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {new Date(activity.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="text-xl font-bold text-foreground">Quick Links</h2>
          <div className="space-y-2">
            {quickLinks.map((link, idx) => (
              <Link
                key={idx}
                href={link.href}
                className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-secondary transition-colors group"
              >
                <span className="text-sm text-foreground">{link.label}</span>
                <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
