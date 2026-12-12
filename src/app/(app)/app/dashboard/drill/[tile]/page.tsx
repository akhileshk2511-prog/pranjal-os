import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { requireSession } from '@/lib/auth';
import { formatCount, formatDate } from '@/lib/format';
import { isTileKey, TILES } from '@/modules/dashboards/catalog';
import { DEFAULT_PERIOD, isPeriod, periodRange } from '@/modules/dashboards/period';
import { drillTile } from '@/modules/dashboards/queries';

export const metadata: Metadata = { title: 'Dashboard list' };

type Props = { params: Promise<{ tile: string }>; searchParams: Promise<{ period?: string }> };

async function Body({ params, searchParams }: Props) {
  const session = await requireSession();
  const [{ tile }, sp] = await Promise.all([params, searchParams]);
  if (!isTileKey(tile)) notFound();
  const def = TILES[tile]!;
  const periodKey = isPeriod(sp.period) ? sp.period : DEFAULT_PERIOD;
  const period = periodRange(periodKey);
  const t = await drillTile(session, tile, period);
  if (!t) notFound();
  const when = def.timing === 'now' ? 'Right now' : period.from === period.to ? formatDate(period.from) : `${formatDate(period.from)} to ${formatDate(period.to)}`;
  return (
    <>
      <div className="px-4 pt-4 md:px-6">
        <Link href={`/app/dashboard?period=${periodKey}`} className="inline-flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
          <ArrowLeft className="size-4" aria-hidden /> Dashboard
        </Link>
      </div>
      <PageHeader title={def.label} description={`${when}. ${def.description} ${formatCount(t.rows.length)}${t.truncated ? '+' : ''} rows.`} />
      <div className="px-4 pb-8 md:px-6">
        {t.rows.length === 0 ? (
          <EmptyState title="Nothing to list" description="There are no records behind this number for the period." />
        ) : (
          <div className="overflow-x-auto rounded-md border border-border bg-surface">
            <Table data-testid="drill-table">
              <TableHeader>
                <TableRow>
                  {t.columns.map((c) => (
                    <TableHead key={c}>{c}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.rows.map((r) => (
                  <TableRow key={r.id}>
                    {r.cells.map((c, i) => (
                      <TableCell key={i} className={i === 0 ? 'font-medium' : undefined}>
                        {i === 0 && r.href ? <Link href={r.href} className="text-primary hover:underline">{c}</Link> : c}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {t.truncated ? <p className="mt-2 text-caption text-fg-muted">Showing the first 200. Reports can export the full list.</p> : null}
      </div>
    </>
  );
}

export default function Page(props: Props) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<div className="p-6"><Skeleton className="h-8 w-64" /><Skeleton className="mt-6 h-96" /></div>}>
        <Body {...props} />
      </Suspense>
    </div>
  );
}
