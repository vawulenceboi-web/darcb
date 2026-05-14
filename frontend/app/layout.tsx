import type { Metadata, Viewport } from 'next';
import { Space_Grotesk, Source_Sans_3, JetBrains_Mono } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import { AuthProvider } from '@/lib/auth-context';
import { PWARegister } from './pwa-register';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  weight: ['400', '500', '600', '700'],
});

const sourceSans3 = Source_Sans_3({
  subsets: ['latin'],
  variable: '--font-source-sans-3',
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: 'Darcbugs | Campus Power Bank Rentals',
  description:
    'Darcbugs is a campus power bank rental platform with wallet funding, access card verification, and student-first rental operations.',
  applicationName: 'Darcbugs',
  manifest: '/manifest.webmanifest',
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Darcbugs',
  },
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        sizes: '1024x1024',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        sizes: '1024x1024',
        media: '(prefers-color-scheme: dark)',
      },
    ],
    apple: '/apple-icon.png',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#2f1d14' },
    { media: '(prefers-color-scheme: dark)', color: '#1c120d' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${spaceGrotesk.variable} ${sourceSans3.variable} ${jetbrainsMono.variable} font-sans antialiased`}
      >
        <AuthProvider>
          <PWARegister />
          {children}
          <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}
