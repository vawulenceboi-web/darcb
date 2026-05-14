'use client';

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { BarChart3 } from 'lucide-react';

type AnalyticsResponse = {
  kpis: {
    totalRentalRequests: number;
    activeRentals: number;
    completedRentals: number;
    overdueRentals: number;
  };
  statusDistribution: {
    pending: number;
    approved: number;
    active: number;
    completed: number;
    overdue: number;
  };
  topZones: Array<{ name: string; count: number }>;
  deviceMix: Array<{ label: string; count: number }>;
};

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsResponse>({
    kpis: {
      totalRentalRequests: 0,
      activeRentals: 0,
      completedRentals: 0,
      overdueRentals: 0,
    },
    statusDistribution: {
      pending: 0,
      approved: 0,
      active: 0,
      completed: 0,
      overdue: 0,
    },
    topZones: [],
    deviceMix: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadAnalytics = async () => {
      setIsLoading(true);
      setError('');
      try {
        const res = await fetch('/api/analytics');
        const payload = (await res.json()) as AnalyticsResponse | { error?: string };
        if (!res.ok) {
          throw new Error((payload as { error?: string }).error || 'Failed to load analytics');
        }
        setData(payload as AnalyticsResponse);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load analytics');
      } finally {
        setIsLoading(false);
      }
    };

    void loadAnalytics();
  }, []);

  const totalStatus =
    data.statusDistribution.pending +
    data.statusDistribution.approved +
    data.statusDistribution.active +
    data.statusDistribution.completed +
    data.statusDistribution.overdue;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
          <BarChart3 className="w-8 h-8 text-primary" />
          Analytics
        </h1>
        <p className="text-muted-foreground">
          Power bank rental activity overview
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Rental Requests', value: data.kpis.totalRentalRequests },
          { label: 'Active Rentals', value: data.kpis.activeRentals },
          { label: 'Completed Rentals', value: data.kpis.completedRentals },
          { label: 'Overdue Rentals', value: data.kpis.overdueRentals },
        ].map((stat) => (
          <Card key={stat.label} className="p-6 space-y-2 border-l-4 border-l-primary">
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p className="text-3xl font-bold text-foreground">{stat.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-6">
        <h2 className="text-xl font-bold text-foreground mb-4">Rental Status Distribution</h2>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading distribution...</p>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          <div className="space-y-4">
              {[
                { status: 'Pending', count: data.statusDistribution.pending, color: 'bg-amber-500' },
                { status: 'Approved', count: data.statusDistribution.approved, color: 'bg-blue-500' },
                { status: 'Active', count: data.statusDistribution.active, color: 'bg-emerald-500' },
                { status: 'Completed', count: data.statusDistribution.completed, color: 'bg-slate-500' },
                { status: 'Overdue', count: data.statusDistribution.overdue, color: 'bg-rose-500' },
              ].map((item) => {
              const percentage = totalStatus > 0 ? Math.round((item.count / totalStatus) * 100) : 0;
              return (
                <div key={item.status} className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium text-foreground">{item.status}</span>
                    <span className="text-sm text-muted-foreground">
                      {item.count} ({percentage}%)
                    </span>
                  </div>
                  <div className="w-full bg-secondary rounded-full h-2 overflow-hidden">
                    <div className={`h-full ${item.color}`} style={{ width: `${percentage}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <h2 className="text-xl font-bold text-foreground mb-4">Top Rental Locations</h2>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading locations...</p>
          ) : error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : data.topZones.length === 0 ? (
            <p className="text-sm text-muted-foreground">No rental location data yet.</p>
          ) : (
            <div className="space-y-3">
              {data.topZones.map((zone) => (
                <div key={zone.name} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <span className="text-sm text-foreground">{zone.name}</span>
                  <span className="text-sm text-muted-foreground">{zone.count}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="text-xl font-bold text-foreground mb-4">Power Bank Mix</h2>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading device mix...</p>
          ) : error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : data.deviceMix.length === 0 ? (
            <p className="text-sm text-muted-foreground">No device data yet.</p>
          ) : (
            <div className="space-y-3">
              {data.deviceMix.map((item) => (
                <div key={item.label} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                  <span className="text-sm text-foreground">{item.label}</span>
                  <span className="text-sm text-muted-foreground">{item.count}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
