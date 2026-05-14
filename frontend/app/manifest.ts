import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Darcbugs Campus Power Bank Rentals',
    short_name: 'Darcbugs',
    description:
      'Student-first campus power bank rental platform with wallet funding, access card unlock, and structured rental support.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    background_color: '#f8f3ec',
    theme_color: '#2f1d14',
    orientation: 'portrait',
    categories: ['productivity', 'utilities', 'education'],
    icons: [
      {
        src: '/icon-light-32x32.png',
        sizes: '1024x1024',
      },
      {
        src: '/icon-dark-32x32.png',
        sizes: '1024x1024',
      },
      {
        src: '/apple-icon.png',
        sizes: '1024x1024',
      },
    ],
    shortcuts: [
      {
        name: 'Open Dashboard',
        short_name: 'Dashboard',
        url: '/dashboard',
      },
      {
        name: 'Staff Scanner',
        short_name: 'Scanner',
        url: '/dashboard/staff-scanner',
      },
      {
        name: 'PWA Center',
        short_name: 'PWA',
        url: '/dashboard/pwa',
      },
    ],
  };
}
