import type { Metadata, Viewport } from 'next';
import { KioskServiceWorker } from '@/modules/walkins/components/kiosk-sw';

export const metadata: Metadata = {
  title: 'Check in',
  manifest: '/kiosk/manifest.webmanifest',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'Check in', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function KioskLayout({ children }: LayoutProps<'/kiosk'>) {
  return (
    <div className="min-h-dvh bg-canvas text-fg">
      {children}
      <KioskServiceWorker />
    </div>
  );
}
