import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatCount, formatPerSqft, formatRent } from '@/lib/format';
import { can } from '@/lib/rbac';
import { Section } from '@/modules/bookings/components/bits';
import { marketInsights } from '@/modules/insights/queries';
import { monthLabel } from '@/modules/reviews/rules';

export const metadata: Metadata = { title: 'Market insights' };

const th = 'py-2 pr-3 text-left font-medium text-fg-muted whitespace-nowrap';
const td = 'py-2 pr-3 align-top tnum';
const dash = 'Not enough data';

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await requireSession();
  if (!can(s, 'reports', 'view')) notFound();
  const sp = await searchParams;
  const market = typeof sp.market === 'string' ? sp.market : null;
  const d = await marketInsights(s, market);
  const picked = d.markets.find((m) => m.id === d.marketId) ?? null;
  const maxNew = Math.max(1, ...d.trend.map((t) => t.newSale + t.newRent));
  return (
    <>
      <PageHeader
        title="Market insights"
        description="Built from our own listings only: asking prices and rents, stock and time on market. It is not registry or portal data, so read it as our view of each area."
      />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-4" data-testid="insight-tiles">
          <StatTile label="Live for sale" value={formatCount(d.totals.liveSale)} hint={picked ? picked.name : 'All areas'} />
          <StatTile label="Live for rent" value={formatCount(d.totals.liveRent)} hint={picked ? picked.name : 'All areas'} />
          <StatTile label="Median asking price" value={d.totals.medianSalePerSqftPaise == null ? dash : formatPerSqft(d.totals.medianSalePerSqftPaise)} hint={d.totals.salePerSqftChangePct == null ? 'Carpet area, live listings' : `${d.totals.salePerSqftChangePct > 0 ? '+' : ''}${d.totals.salePerSqftChangePct}% over the months shown`} />
          <StatTile label="Median rent" value={d.totals.medianRentPerSqftPaise == null ? dash : `${formatPerSqft(d.totals.medianRentPerSqftPaise)} a month`} hint="Carpet area, live listings" />
        </div>

        <Section title="By micro-market" testId="insight-markets">
          {d.markets.length === 0 ? (
            <p className="text-ui text-fg-muted">No listings yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-ui-sm">
                <thead>
                  <tr>
                    <th className={th}>Area</th>
                    <th className={`${th} text-right`}>For sale</th>
                    <th className={`${th} text-right`}>For rent</th>
                    <th className={`${th} text-right`}>Asking per sq ft</th>
                    <th className={`${th} text-right`}>Rent per sq ft</th>
                    <th className={`${th} text-right`}>Median rent</th>
                    <th className={`${th} text-right`}>Median days listed</th>
                    <th className={`${th} text-right`}>Closed, 90 days</th>
                    <th className={`${th} text-right`}>Price drops, 90 days</th>
                  </tr>
                </thead>
                <tbody>
                  {d.markets.map((m) => (
                    <tr key={m.id} className={`border-t border-border ${m.id === d.marketId ? 'bg-canvas-alt' : ''}`} data-testid="insight-market-row">
                      <td className="py-2 pr-3">
                        <Link className="font-medium hover:underline" href={m.id === d.marketId ? '/app/insights' : `/app/insights?market=${m.id}`}>{m.name}</Link>
                      </td>
                      <td className={`${td} text-right`}>{formatCount(m.liveSale)}</td>
                      <td className={`${td} text-right`}>{formatCount(m.liveRent)}</td>
                      <td className={`${td} text-right`}>{m.medianSalePerSqftPaise == null ? 'None' : formatPerSqft(m.medianSalePerSqftPaise)}</td>
                      <td className={`${td} text-right`}>{m.medianRentPerSqftPaise == null ? 'None' : formatPerSqft(m.medianRentPerSqftPaise)}</td>
                      <td className={`${td} text-right`}>{m.medianRentPaise == null ? 'None' : formatRent(m.medianRentPaise)}</td>
                      <td className={`${td} text-right`}>{m.medianDaysListed == null ? 'None' : formatCount(m.medianDaysListed)}</td>
                      <td className={`${td} text-right`}>{formatCount(m.closed90d)}</td>
                      <td className={`${td} text-right`}>{formatCount(m.priceDrops90d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title={picked ? `Last 12 months in ${picked.name}` : 'Last 12 months, all areas'} testId="insight-trend">
          <ul className="grid gap-2">
            {d.trend.map((t) => (
              <li key={t.month} className="grid grid-cols-[6rem_1fr_9rem_9rem] items-center gap-3 text-ui-sm">
                <span className="text-fg-muted">{monthLabel(t.month)}</span>
                <span className="flex h-3 overflow-hidden rounded-full bg-canvas-alt" aria-label={`${t.newSale} for sale and ${t.newRent} for rent listed`}>
                  <span className="bg-primary" style={{ width: `${(t.newSale / maxNew) * 100}%` }} />
                  <span className="bg-info" style={{ width: `${(t.newRent / maxNew) * 100}%` }} />
                </span>
                <span className="tnum text-right">{t.medianSalePerSqftPaise == null ? 'No sale data' : formatPerSqft(t.medianSalePerSqftPaise)}</span>
                <span className="tnum text-right">{t.medianRentPerSqftPaise == null ? 'No rent data' : `${formatPerSqft(t.medianRentPerSqftPaise)} rent`}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-caption text-fg-muted">Bars: listings added that month, sale in brand colour and rent in blue. Prices are the median of listings added that month.</p>
        </Section>
      </div>
    </>
  );
}

export default function Page(props: PageProps<'/app/insights'>) {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body searchParams={props.searchParams} />
    </Suspense>
  );
}
