'use client';

import { useEffect } from 'react';

export function PWARegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      return;
    }

    const clearDevServiceWorkers = async () => {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));

      if ('caches' in window) {
        const cacheKeys = await caches.keys();
        await Promise.all(cacheKeys.map((cacheKey) => caches.delete(cacheKey)));
      }
    };

    const register = async () => {
      if (process.env.NODE_ENV !== 'production') {
        await clearDevServiceWorkers();
        return;
      }

      try {
        const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        registration.update().catch(() => undefined);
      } catch {
        // Registration failure should not block normal web usage.
      }
    };

    void register();
  }, []);

  return null;
}
