'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, MapPin, CheckCircle } from 'lucide-react';

type OrderDetail = {
  id: string;
  orderId: string;
  deviceType: string;
  quantity: number;
  duration: number;
  dailyRate: number | null;
  subtotal: number | null;
  discount: number | null;
  totalAmount: number | null;
  depositAmount: number | null;
  totalWithDeposit: number | null;
  status: 'pending' | 'approved' | 'active' | 'completed' | 'rejected';
  paymentMethod: string;
  location: string;
  pickupDate: string;
  notes: string | null;
  createdAt: string;
};

export default function OrderDetailsPage({ params }: { params: { id: string } }) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadOrder = async () => {
      setIsLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/rental-orders/${params.id}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load order');
        }
        setOrder(data.order);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load order');
      } finally {
        setIsLoading(false);
      }
    };
    loadOrder();
  }, [params.id]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'text-green-600 dark:text-green-400';
      case 'approved':
        return 'text-blue-600 dark:text-blue-400';
      case 'pending':
        return 'text-yellow-600 dark:text-yellow-400';
      case 'completed':
        return 'text-gray-600 dark:text-gray-400';
      default:
        return 'text-gray-600 dark:text-gray-400';
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6 max-w-3xl">
        <Card className="p-8 text-center">
          <p className="text-muted-foreground">Loading order...</p>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6 max-w-3xl">
        <Card className="p-8 text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Link href="/dashboard/rent-power-source/orders" className="mt-4 inline-block">
            <Button>Back to Orders</Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (!order) {
    return null;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Link href="/dashboard/rent-power-source/orders">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          </Link>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">{order.orderId}</h1>
            <p className={`text-lg font-semibold mt-1 ${getStatusColor(order.status)}`}>
              {order.status === 'active'
                ? 'Active'
                : order.status === 'approved'
                  ? 'Approved'
                  : order.status === 'completed'
                    ? 'Completed'
                    : order.status === 'rejected'
                      ? 'Rejected'
                    : 'Pending'}
            </p>
          </div>
        </div>
      </div>

      {/* Main Info Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Device Info */}
        <Card className="p-6">
          <div className="space-y-4">
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1">DEVICE</p>
              <p className="text-lg font-semibold text-foreground">{order.deviceType}</p>
              <p className="text-sm text-muted-foreground">Quantity: {order.quantity} units</p>
            </div>
            <div className="pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground font-medium mb-1">DURATION</p>
              <p className="text-lg font-semibold text-foreground">{order.duration} days</p>
              <p className="text-sm text-muted-foreground">Pickup date: {new Date(order.pickupDate).toLocaleDateString()}</p>
            </div>
          </div>
        </Card>

        {/* Location Info */}
        <Card className="p-6">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1">LOCATION</p>
                <p className="text-sm font-semibold text-foreground">{order.location}</p>
              </div>
            </div>
            <div className="pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground font-medium mb-1">PAYMENT METHOD</p>
              <p className="text-sm font-semibold text-foreground capitalize">{order.paymentMethod}</p>
            </div>
          </div>
        </Card>
      </div>

      {/* Timeline */}
      <Card className="p-6">
        <h3 className="text-lg font-semibold text-foreground mb-6">Order Timeline</h3>
        <div className="space-y-6">
          {[
            {
              icon: CheckCircle,
              date: new Date(order.createdAt).toLocaleDateString(),
              title: 'Order Created',
              description: 'Your rental request was submitted',
              pending: false,
            },
            {
              icon: CheckCircle,
              date: new Date(order.pickupDate).toLocaleDateString(),
              title: 'Pickup Scheduled',
              description: 'We will confirm a pickup time',
              pending: true,
            },
          ].map((event, idx) => {
            const Icon = event.icon;
            return (
              <div key={idx} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    event.pending ? 'bg-yellow-100 dark:bg-yellow-950' : 'bg-green-100 dark:bg-green-950'
                  }`}>
                    <Icon className={`w-5 h-5 ${
                      event.pending ? 'text-yellow-600 dark:text-yellow-400' : 'text-green-600 dark:text-green-400'
                    }`} />
                  </div>
                  {idx < 1 && <div className="w-0.5 h-12 bg-border mt-2" />}
                </div>
                <div className="pt-1">
                  <p className="text-xs text-muted-foreground font-medium">{event.date}</p>
                  <p className="font-semibold text-foreground">{event.title}</p>
                  <p className="text-sm text-muted-foreground">{event.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Price Breakdown */}
      <Card className="p-6 bg-gradient-to-br from-primary/5 to-secondary/5">
        <h3 className="text-lg font-semibold text-foreground mb-6">Price Breakdown</h3>
        <div className="space-y-4">
          <div className="flex justify-between text-sm">
            <span className="text-foreground">Daily Rate</span>
            <span className="font-medium text-foreground">
              {order.dailyRate ? `₦${order.dailyRate.toLocaleString()}` : 'Quote'}
            </span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-foreground">{order.duration} days × {order.quantity} unit(s)</span>
            <span className="font-medium text-foreground">
              {order.subtotal ? `₦${order.subtotal.toLocaleString()}` : 'Quote'}
            </span>
          </div>
          {order.discount ? (
            <div className="flex justify-between text-sm pt-2 border-t border-primary/20">
              <span className="text-green-600 dark:text-green-400">Discount Applied</span>
              <span className="font-medium text-green-600 dark:text-green-400">-₦{order.discount.toLocaleString()}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-base pt-2 border-t border-primary/20">
            <span className="font-semibold text-foreground">Rental Amount</span>
            <span className="text-xl font-bold text-primary">
              {order.totalAmount ? `₦${order.totalAmount.toLocaleString()}` : 'Quote'}
            </span>
          </div>
          <div className="flex justify-between text-sm pt-4 border-t border-primary/20">
            <span className="text-muted-foreground">Refundable Deposit</span>
            <span className="font-medium text-foreground">
              {order.depositAmount ? `₦${order.depositAmount.toLocaleString()}` : 'Quote'}
            </span>
          </div>
          <div className="flex justify-between text-base pt-2 border-t border-primary/20">
            <span className="font-semibold text-foreground">Total Paid</span>
            <span className="text-xl font-bold text-primary">
              {order.totalWithDeposit ? `₦${order.totalWithDeposit.toLocaleString()}` : 'Quote'}
            </span>
          </div>
        </div>
      </Card>

      {/* Notes */}
      {order.notes && (
        <Card className="p-6 border-l-4 border-l-primary">
          <h3 className="text-sm font-semibold text-foreground mb-2">Notes</h3>
          <p className="text-sm text-muted-foreground">{order.notes}</p>
        </Card>
      )}

      {/* Actions */}
      {order.status === 'active' && (
        <div className="flex gap-4">
          <Link href="/dashboard/rent-power-source/orders" className="flex-1">
            <Button variant="outline" className="w-full">
              Back to Orders
            </Button>
          </Link>
          <Button className="flex-1">Schedule Return</Button>
        </div>
      )}
    </div>
  );
}
