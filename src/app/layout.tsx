import type { Metadata, Viewport } from 'next';
import { preload } from 'react-dom';
import { BRAND } from '@/lib/brand';
import './globals.css';

export const metadata: Metadata = {
  // Link previews need full addresses. Set APP_URL for the build as well as for the running app.
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  title: { default: `${BRAND.name}: ${BRAND.tagline.toLowerCase()}`, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  formatDetection: { telephone: false, email: false, address: false },
  openGraph: { type: 'website', siteName: BRAND.name },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  for (const font of ['special-gothic-latin', 'special-gothic-expanded-latin']) {
    preload(`/fonts/${font}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  }
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
