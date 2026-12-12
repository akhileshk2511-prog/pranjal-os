import { Suspense } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatBhk, formatDate, formatINR } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { shortlist } from '@/modules/portal/buyer/queries';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { Empty, TenantFrame } from '@/modules/portal/tenant/frame';

export const metadata = { title: 'Shortlist' };

async function Body() {
  const s = await requirePortalSession(['tenant', 'buyer']);
  const list = await shortlist(s, 100);
  return (
    <TenantFrame session={s} active="/portal/tenant/shortlist">
      <h1 className="mb-1 font-display text-h2 font-bold">Shortlist</h1>
      <p className="mb-4 text-ui text-fg-muted">Homes your agent shared with you, newest first.</p>
      {list.length ? (
        <ul className="space-y-2" data-testid="shortlist">
          {list.map((x) => (
            <li key={x.listingId} className="flex gap-3 rounded-md border border-border bg-surface p-3" data-testid="shortlist-item" data-code={x.code}>
              {x.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- small thumbnail from the public media bucket
                <img src={x.coverUrl} alt="" width={96} height={72} loading="lazy" className="h-18 w-24 shrink-0 rounded-sm object-cover" />
              ) : (
                <div className="h-18 w-24 shrink-0 rounded-sm bg-neutral-100" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="line-clamp-2 font-medium">{x.title}</div>
                  {x.available ? null : <Badge variant="neutral">No longer available</Badge>}
                </div>
                <div className="text-caption text-fg-muted">
                  {[x.code, x.bhk ? formatBhk(x.bhk) : null, x.market].filter(Boolean).join(', ')}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-ui">
                  <span className="font-medium tabular-nums">{x.rentPaise ? `${formatINR(x.rentPaise)} a month` : x.pricePaise ? formatINR(x.pricePaise) : 'Price on request'}</span>
                  <span className="text-caption text-fg-muted">Shared {formatDate(x.sharedAt)}</span>
                </div>
                {x.path && x.available ? (
                  <Link href={x.path} className="mt-1 inline-block text-ui text-primary underline-offset-4 hover:underline">
                    View details
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty testId="shortlist-empty">Nothing here yet. Homes your agent shares on WhatsApp or email will show up here.</Empty>
      )}
    </TenantFrame>
  );
}

export default function ShortlistPage() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body />
    </Suspense>
  );
}
