// Shared mobile-first shell for every portal: light header with the logo, the person's first name, sign out, and a
// bottom tab bar on phones (top tabs on wider screens). Server component; only sign out and switch are client islands.
// Usage (any portal):
//   <PortalShell session={s} nav={[{ href: '/portal/owner', label: 'Home', icon: 'home' }]} active="/portal/owner">...</PortalShell>
import Link from 'next/link';
import { Building2, FileText, Home, Inbox, KeyRound, Users, Wallet } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { cn } from '@/lib/utils';
import type { PortalSession } from '../auth';
import { PortalMenu } from './portal-menu';

const ICONS = { home: Home, listings: Building2, lease: KeyRound, documents: FileText, payments: Wallet, leads: Users, inbox: Inbox } as const;
export type PortalIcon = keyof typeof ICONS;

export interface PortalNavItem {
  href: string;
  label: string;
  icon: PortalIcon;
}

export const PORTAL_LABEL: Record<PortalSession['kind'], string> = { owner: 'Owner portal', tenant: 'Tenant portal', buyer: 'Buyer portal', partner: 'Partner portal' };

export function PortalShell({ session, nav, active, children }: { session: PortalSession; nav: PortalNavItem[]; active: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-fg" data-testid="portal-shell" data-kind={session.kind}>
      <header className="sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-3 px-4">
          <Link href={nav[0]?.href ?? '/portal'} aria-label={`${PORTAL_LABEL[session.kind]} home`} className="shrink-0">
            <Logo height={28} priority />
          </Link>
          <span className="hidden text-caption text-neutral-600 sm:inline">{PORTAL_LABEL[session.kind]}</span>
          <div className="ml-auto">
            <PortalMenu firstName={session.firstName} kind={session.kind} others={session.otherKinds.map((o) => ({ kind: o.kind, label: PORTAL_LABEL[o.kind] }))} />
          </div>
        </div>
        {nav.length > 1 ? (
          <nav aria-label="Portal" className="mx-auto hidden max-w-3xl gap-1 px-4 pb-2 sm:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active === n.href ? 'page' : undefined} className={cn('rounded-sm px-3 py-1.5 text-ui', active === n.href ? 'bg-brand-50 font-medium text-brand-700' : 'text-fg-muted hover:bg-neutral-100')}>
                {n.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-4 pb-24 sm:pb-10">{children}</main>
      {nav.length > 1 ? (
        <nav aria-label="Portal" className="fixed inset-x-0 bottom-0 z-20 grid border-t border-border bg-white pb-[env(safe-area-inset-bottom)] sm:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map((n) => {
            const Icon = ICONS[n.icon];
            const on = active === n.href;
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined} className={cn('flex h-14 flex-col items-center justify-center gap-0.5 text-caption', on ? 'font-medium text-brand-700' : 'text-fg-muted')}>
                <Icon className="size-5" aria-hidden />
                {n.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

/** Placeholder while a portal page streams in. Same frame, so nothing jumps. */
export function PortalSkeleton() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas" aria-busy="true">
      <div className="h-14 border-b border-border bg-white" />
      <div className="mx-auto w-full max-w-3xl space-y-3 px-4 pt-4">
        <div className="h-7 w-48 animate-pulse rounded-sm bg-neutral-100" />
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-md bg-neutral-100" />
          ))}
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-md bg-neutral-100" />
        ))}
      </div>
    </div>
  );
}

/** Small number tile used on portal home screens. */
export function StatTile({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3" data-testid={testId}>
      <div className="text-caption text-fg-muted">{label}</div>
      <div className="font-display text-h3 font-bold tabular-nums">{value}</div>
      {hint ? <div className="text-caption text-fg-muted">{hint}</div> : null}
    </div>
  );
}
