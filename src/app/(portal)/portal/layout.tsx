import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: { default: 'Client portal', template: '%s | Client portal' },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#FFFFFF', width: 'device-width', initialScale: 1 };

export default function PortalLayout({ children }: LayoutProps<'/portal'>) {
  return children;
}
