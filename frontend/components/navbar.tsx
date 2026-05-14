'use client';

import { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Menu, X } from 'lucide-react';
import { SidebarMenu } from './sidebar-menu';

export function Navbar() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { user } = useAuth();

  return (
    <>
      <nav className="sticky top-0 z-40 bg-primary text-primary-foreground shadow-lg pt-[env(safe-area-inset-top)]">
        <div className="flex h-16 items-center justify-between px-3 sm:px-4">
          <div className="flex items-center gap-3">
            <img
              src="/apple-icon.png"
              alt="Darcbugs"
              className="h-9 w-auto object-contain"
            />
          </div>

          <div className="hidden md:flex items-center gap-4">
            <span className="text-sm opacity-90">{user?.email}</span>
            <Button
              variant="ghost"
              size="sm"
              className="text-primary-foreground hover:bg-primary/80"
            >
              Profile
            </Button>
          </div>

          <button
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="rounded p-2 hover:bg-primary/80 md:hidden"
            aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
          >
            {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>

      {isMenuOpen && <SidebarMenu onClose={() => setIsMenuOpen(false)} />}
    </>
  );
}
