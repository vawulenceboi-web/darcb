'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ArrowLeft, ChevronRight, Clock, CheckCircle, AlertCircle, Zap } from 'lucide-react';

interface Order {
  id: string;
  orderId: string;
  deviceType: string;
  quantity: number;
  duration: number;
  totalAmount: number | null;
  status: 'pending' | 'approved' | 'rejected' | 'active' | 'completed';
  location: string;
  pickupDate: string;
  expectedReturnDate: string | null;
  createdAt: string;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const loadOrders = async () => {
      setIsLoading(true);
      setError('');
      try {
        const res = await fetch('/api/rental-orders');
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load orders');
        }
        setOrders(data.orders);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load orders');
      } finally {
        setIsLoading(false);
      }
    };
    loadOrders();
  }, []);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200';
      case 'approved':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-200';
      case 'rejected':
        return 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200';
      case 'completed':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-200';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-950 dark:text-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <Zap className="w-4 h-4" />;
      case 'approved':
        return <CheckCircle className="w-4 h-4" />;
      case 'pending':
        return <Clock className="w-4 h-4" />;
      case 'rejected':
        return <AlertCircle className="w-4 h-4" />;
      case 'completed':
        return <CheckCircle className="w-4 h-4" />;
      default:
        return <Clock className="w-4 h-4" />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'active':
        return 'Active';
      case 'approved':
        return 'Approved';
      case 'pending':
        return 'Pending';
      case 'rejected':
        return 'Rejected';
      case 'completed':
        return 'Completed';
      default:
        return status;
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Link href="/dashboard/rent-power-source">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-foreground">My Power Bank Rental Orders</h1>
        <p className="text-muted-foreground">Track and manage your power bank rental requests</p>
      </div>

      {isLoading ? (
        <Card className="p-12 text-center">
          <p className="text-muted-foreground">Loading rental orders...</p>
        </Card>
      ) : error ? (
        <Card className="p-12 text-center">
          <p className="text-sm text-destructive">{error}</p>
        </Card>
      ) : orders.length === 0 ? (
        <Card className="p-12 text-center">
          <div className="space-y-4">
            <div className="w-16 h-16 rounded-lg bg-secondary flex items-center justify-center mx-auto">
              <Zap className="w-8 h-8 text-muted-foreground" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-foreground">No Orders Yet</h3>
              <p className="text-muted-foreground mt-1">Start by creating a new power bank rental request</p>
            </div>
            <Link href="/dashboard/rent-power-source/request">
              <Button>Create Rental Request</Button>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id} className="hover:shadow-md transition-shadow">
              <div className="p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-3">
                      <h3 className="text-lg font-semibold text-foreground">{order.orderId}</h3>
                      <span className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(order.status)}`}>
                        {getStatusIcon(order.status)}
                        {getStatusText(order.status)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                      <div>
                        <p className="text-muted-foreground text-xs mb-1">Device</p>
                        <p className="font-medium text-foreground">{order.deviceType}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs mb-1">Quantity</p>
                        <p className="font-medium text-foreground">{order.quantity} unit{order.quantity > 1 ? 's' : ''}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs mb-1">Location</p>
                        <p className="font-medium text-foreground">{order.location}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground text-xs mb-1">Duration</p>
                        <p className="font-medium text-foreground">{order.duration} days</p>
                      </div>
                    </div>

                    <div className="mt-4 pt-4 border-t border-border">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                        <div>
                          <p className="text-muted-foreground text-xs mb-1">Pickup Date</p>
                          <p className="font-medium text-foreground">{new Date(order.pickupDate).toLocaleDateString()}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground text-xs mb-1">Return Date</p>
                          <p className="font-medium text-foreground">
                            {order.expectedReturnDate
                              ? new Date(order.expectedReturnDate).toLocaleDateString()
                              : 'TBD'}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground text-xs mb-1">Total Amount</p>
                          <p className="font-bold text-primary text-lg">
                            {order.totalAmount && order.totalAmount > 0
                              ? `₦${order.totalAmount.toLocaleString()}`
                              : 'Quote'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <Link href={`/dashboard/rent-power-source/orders/${order.id}`}>
                    <Button variant="ghost" size="sm" className="gap-2">
                      <span>Details</span>
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
