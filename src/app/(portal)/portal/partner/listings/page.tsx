import { Suspense } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { formatArea, formatBhk, formatINR } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { PartnerFrame } from '@/modules/portal/partner/frame';
import { coBrokeListings } from '@/modules/portal/partner/queries';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { cn } from '@/lib/utils';

export const metadata = { title: 'Co-broke listings' };

async function Body({ searchParams }: { searchParams: Promise<{ type?: string; q?: string }> }) {
  const s = await requirePortalSession('partner');
  const sp = await searchParams;
  const type = sp.type === 'rent' || sp.type === 'sale' ? sp.type : undefined;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 60) : '';
  const rows = await coBrokeListings(s, { type, q });
  const tab = (t: 'all' | 'rent' | 'sale', label: string) => {
    const on = (type ?? 'all') === t;
    const params = new URLSearchParams();
    if (t !== 'all') params.set('type', t);
    if (q) params.set('q', q);
    return (
      <Link href={`/portal/partner/listings${params.size ? `?${params}` : ''}`} aria-current={on ? 'page' : undefined} className={cn('rounded-sm px-3 py-1.5 text-ui', on ? 'bg-brand-50 font-medium text-brand-700' : 'text-fg-muted hover:bg-neutral-100')}>
        {label}
      </Link>
    );
  };
  return (
    <PartnerFrame session={s} active="/portal/partner/listings">
      <h1 className="mb-1 font-display text-h2 font-bold">Co-broke listings</h1>
      <p className="mb-3 text-ui text-fg-muted">Owner details and unit numbers stay with us. Register your client before the visit to protect them.</p>
      <form className="mb-3 flex gap-2" action="/portal/partner/listings">
        {type ? <input type="hidden" name="type" value={type} /> : null}
        <Input name="q" defaultValue={q} placeholder="Search by area, building or code" aria-label="Search listings" />
      </form>
      <div className="mb-3 flex gap-1">
        {tab('all', 'All')}
        {tab('rent', 'Rent')}
        {tab('sale', 'Sale')}
      </div>
      {rows.length ? (
        <ul className="space-y-2" data-testid="cobroke-list">
          {rows.map((l) => (
            <li key={l.id} className="flex gap-3 rounded-md border border-border bg-surface p-3" data-testid="cobroke-listing" data-code={l.code}>
              {l.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- small thumbnail from the public media bucket
                <img src={l.coverUrl} alt="" width={96} height={72} loading="lazy" className="h-18 w-24 shrink-0 rounded-sm object-cover" />
              ) : (
                <div className="h-18 w-24 shrink-0 rounded-sm bg-neutral-100" aria-hidden />
              )}
              <div className="min-w-0 flex-1 text-ui">
                <div className="line-clamp-2 font-medium">{l.title}</div>
                <div className="text-caption text-fg-muted">
                  {[l.code, l.bhk ? formatBhk(l.bhk) : null, l.carpetSqft ? formatArea(l.carpetSqft) : null, l.market].filter(Boolean).join(', ')}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="font-medium tabular-nums">{l.rentPaise ? `${formatINR(l.rentPaise)} a month` : l.pricePaise ? formatINR(l.pricePaise) : 'On request'}</span>
                  {l.splitPercent !== null ? <span className="text-caption text-fg-muted">Your share {l.splitPercent}%</span> : null}
                </div>
                <Link href={`/portal/partner/clients?listing=${encodeURIComponent(l.code)}`} className="mt-1 inline-block text-primary underline-offset-4 hover:underline">
                  Register a client for this
                </Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-border bg-surface p-4 text-ui text-fg-muted" data-testid="cobroke-empty">
          No listings match. Your relationship manager adds new ones every week.
        </p>
      )}
    </PartnerFrame>
  );
}

export default function PartnerListingsPage(props: PageProps<'/portal/partner/listings'>) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body searchParams={props.searchParams as Promise<{ type?: string; q?: string }>} />
    </Suspense>
  );
}
