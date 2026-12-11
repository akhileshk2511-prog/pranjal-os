'use client';
// Small display helpers shared by the buildings, owners and properties screens.
import * as React from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRCompact, formatRent } from '@/lib/format';

export const LISTING_STATUS: Record<string, { label: string; variant: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'accent' }> = {
  draft: { label: 'Draft', variant: 'neutral' },
  available: { label: 'Available', variant: 'success' },
  on_hold: { label: 'On hold', variant: 'warning' },
  under_offer: { label: 'Under offer', variant: 'info' },
  sold: { label: 'Sold', variant: 'brand' },
  rented: { label: 'Rented', variant: 'brand' },
  off_market: { label: 'Off-market', variant: 'neutral' },
  expired: { label: 'Expired', variant: 'danger' },
};
export const LISTING_TYPE: Record<string, string> = {
  resale: 'Resale', rent: 'Rent', lease: 'Lease', new_project: 'New project', pre_leased: 'Pre-leased', redevelopment: 'Redevelopment',
};

export function StatusBadge({ status }: { status: string }) {
  const s = LISTING_STATUS[status] ?? { label: status, variant: 'neutral' as const };
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function priceLabel(l: { pricePaise: number | null; rentPaiseMonthly: number | null; listingType: string }): string {
  if ((l.listingType === 'rent' || l.listingType === 'lease') && l.rentPaiseMonthly) return formatRent(l.rentPaiseMonthly);
  if (l.pricePaise) return formatINRCompact(l.pricePaise);
  if (l.rentPaiseMonthly) return formatRent(l.rentPaiseMonthly);
  return 'Price on request';
}

export interface MiniListing { id: string; code: string; title: string; listingType: string; status: string; pricePaise: number | null; rentPaiseMonthly: number | null }

/** Compact listing rows used inside panels; each links to the listings screen panel. */
export function ListingMiniList({ items, empty }: { items: MiniListing[]; empty: string }) {
  if (!items.length) return <p className="text-ui text-fg-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {items.map((l) => (
        <li key={l.id}>
          <Link href={`/app/listings?panel=${l.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-neutral-50 dark:hover:bg-surface-raised">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ui font-medium">{l.title}</span>
              <span className="block text-caption text-fg-muted">
                {l.code} · {LISTING_TYPE[l.listingType] ?? l.listingType}
              </span>
            </span>
            <span className="text-ui tabular-nums">{priceLabel(l)}</span>
            <StatusBadge status={l.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function PanelLoading() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
    </div>
  );
}

export function Chips({ items }: { items: string[] }) {
  if (!items.length) return <p className="text-ui text-fg-muted">None recorded</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <li key={i}><Badge variant="neutral">{i}</Badge></li>
      ))}
    </ul>
  );
}

/** "" -> null, "12" -> 12 for optional numeric inputs. */
export function num(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function Placeholder({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-border p-6 text-center">
      <p className="text-ui font-medium">{title}</p>
      <p className="mt-1 text-ui-sm text-fg-muted">{children}</p>
    </div>
  );
}
