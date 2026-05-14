'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Zap, Clock, MapPin, DollarSign, ArrowRight, BarChart3 } from 'lucide-react';

export default function RentPowerSourcePage() {
  const features = [
    {
      icon: Zap,
      title: 'Power Bank Rental',
      description: 'Rent verified power banks only for reliable campus charging',
    },
    {
      icon: Clock,
      title: 'Flexible Duration',
      description: 'Rent for hours, days, or longer-term needs',
    },
    {
      icon: MapPin,
      title: 'Office Collection',
      description: 'Pick up from Darcbugs office after card scan, PIN check, and release approval',
    },
    {
      icon: DollarSign,
      title: 'Transparent Pricing',
      description: 'Clear rates with refundable deposits when required',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
        <h1 className="text-3xl font-bold text-foreground text-balance">
          Rent Power Banks
        </h1>
        <p className="text-muted-foreground">
          Daily power bank rental service for students and campus workers
        </p>
      </div>
        <Link href="/dashboard/rent-power-source/orders">
          <Button variant="outline" className="gap-2">
            <BarChart3 className="w-4 h-4" />
            <span className="hidden sm:inline">My Orders</span>
          </Button>
        </Link>
      </div>

      {/* Features Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {features.map((feature, idx) => {
          const Icon = feature.icon;
          return (
            <Card key={idx} className="p-6">
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Icon className="w-6 h-6 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground">{feature.description}</p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Main CTA */}
      <Card className="p-8 bg-gradient-to-br from-primary/5 to-secondary/5 border border-primary/20">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-foreground">Ready to rent?</h2>
            <p className="text-muted-foreground max-w-md">
              Select the power bank type, duration, and collection plan for your next rental request.
            </p>
          </div>
          <Link href="/dashboard/rent-power-source/request" className="flex-shrink-0">
            <Button size="lg" className="gap-2">
              Start Rental
              <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>
      </Card>

      {/* How It Works */}
      <div className="space-y-4">
        <h3 className="text-xl font-bold text-foreground">How it works</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { step: '1', title: 'Request', description: 'Fill in your rental details' },
            { step: '2', title: 'Confirm', description: 'Staff confirm your account, pricing, and availability' },
            { step: '3', title: 'Collect', description: 'Scan your access card, enter your PIN, and receive your power bank' },
          ].map((item, idx) => (
            <Card key={idx} className="p-6">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">
                  {item.step}
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">{item.title}</h4>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Pricing Info */}
      <Card className="p-6 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800">
        <h3 className="font-semibold text-blue-900 dark:text-blue-100 mb-3">Rental Rates & Terms</h3>
        <ul className="space-y-2 text-sm text-blue-800 dark:text-blue-200">
          <li>• Power bank pricing depends on capacity and duration</li>
          <li>• One-time student registration fee is ₦500</li>
          <li>• Refundable deposit may apply for certain devices</li>
          <li>• Returns follow Darcbugs office and kiosk procedures</li>
          <li>• We&apos;ll confirm totals before you pay</li>
        </ul>
      </Card>
    </div>
  );
}
