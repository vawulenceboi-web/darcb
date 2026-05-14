'use client';

import { Navbar } from '@/components/navbar';
import { ProtectedRoute } from '@/components/protected-route';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ProtectedRoute>
      <div className="flex flex-col min-h-screen bg-background">
        <Navbar />
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 sm:px-4 md:px-6 md:pt-5">
          {children}
        </main>
      </div>
    </ProtectedRoute>
  );
}
