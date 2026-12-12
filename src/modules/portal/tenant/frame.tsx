// Tenant/buyer portal frame: the shared portal shell with this portal's tabs.
import type { PortalSession } from '@/modules/portal/auth';
import { PortalShell, type PortalNavItem } from '@/modules/portal/shell/portal-shell';

export const TENANT_NAV: PortalNavItem[] = [
  { href: '/portal/tenant', label: 'Home', icon: 'home' },
  { href: '/portal/tenant/shortlist', label: 'Shortlist', icon: 'listings' },
  { href: '/portal/tenant/payments', label: 'Payments', icon: 'payments' },
  { href: '/portal/tenant/repairs', label: 'Repairs', icon: 'lease' },
  { href: '/portal/tenant/documents', label: 'Documents', icon: 'documents' },
];

export function TenantFrame({ session, active, children }: { session: PortalSession; active: string; children: React.ReactNode }) {
  return (
    <PortalShell session={session} nav={TENANT_NAV} active={active}>
      {children}
    </PortalShell>
  );
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mt-6 mb-2 flex items-center justify-between gap-2 first:mt-0">
      <h2 className="font-display text-h4 font-semibold">{children}</h2>
      {action}
    </div>
  );
}

export function Empty({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="rounded-md border border-dashed border-border bg-surface p-4 text-ui text-fg-muted" data-testid={testId}>
      {children}
    </p>
  );
}
