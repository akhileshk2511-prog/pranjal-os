// Partner portal frame: the shared portal shell with partner tabs.
import type { PortalSession } from '@/modules/portal/auth';
import { PortalShell, type PortalNavItem } from '@/modules/portal/shell/portal-shell';

export const PARTNER_NAV: PortalNavItem[] = [
  { href: '/portal/partner', label: 'Home', icon: 'home' },
  { href: '/portal/partner/listings', label: 'Listings', icon: 'listings' },
  { href: '/portal/partner/clients', label: 'Clients', icon: 'leads' },
  { href: '/portal/partner/passbook', label: 'Passbook', icon: 'payments' },
];

export function PartnerFrame({ session, active, children }: { session: PortalSession; active: string; children: React.ReactNode }) {
  return (
    <PortalShell session={session} nav={PARTNER_NAV} active={active}>
      {children}
    </PortalShell>
  );
}
