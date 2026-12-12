import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate, formatINRCompact } from '@/lib/format';
import { assertCan, can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { NewDealDialog } from '@/modules/deals/components/new-deal-dialog';
import { listDeals } from '@/modules/deals/queries';
import { DEAL_TYPE_LABEL, isRentDeal, type DealStatus, type DealType } from '@/modules/deals/service';

export const metadata: Metadata = { title: 'Deals' };

type SP = Promise<{ status?: string; type?: string; q?: string }>;
const STATUSES: { key: DealStatus | 'all'; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'won', label: 'Won' },
  { key: 'lost', label: 'Lost' },
  { key: 'all', label: 'All' },
];
const tab = (on: boolean) => cn('rounded-xs px-3 py-1', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  assertCan(session, 'deals', 'view');
  const sp = await searchParams;
  const status = (STATUSES.find((s) => s.key === sp.status)?.key ?? 'open') as DealStatus | 'all';
  const type = sp.type && sp.type in DEAL_TYPE_LABEL ? (sp.type as DealType) : undefined;
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 60) : '';
  const rows = await listDeals(session, { status, type, q });
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ status, type, q, ...patch }).filter((e): e is [string, string] => !!e[1] && !(e[0] === 'status' && e[1] === 'open')));
    const s = p.toString();
    return s ? `/app/deals?${s}` : '/app/deals';
  };
  const pipelineValue = rows.filter((r) => r.status === 'open' && r.valuePaise && !isRentDeal(r.dealType)).reduce((a, r) => a + (r.valuePaise ?? 0), 0);
  return (
    <>
      <PageHeader
        title="Deals"
        description={status === 'open' && pipelineValue ? `${rows.length} open, ${formatINRCompact(pipelineValue)} in sale value under negotiation` : 'Offers, counter offers and documents for every deal in negotiation.'}
        actions={can(session, 'deals', 'create') ? <NewDealDialog /> : undefined}
      />
      <div className="flex flex-col gap-3 px-4 pb-8 md:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Deal status">
            {STATUSES.map((s) => (
              <Link key={s.key} href={href({ status: s.key })} aria-current={status === s.key ? 'page' : undefined} className={tab(status === s.key)}>{s.label}</Link>
            ))}
          </nav>
          <nav className="flex flex-wrap gap-1 text-caption" aria-label="Deal type">
            <Link href={href({ type: undefined })} className={cn('rounded-full border px-2.5 py-1', !type ? 'border-primary bg-brand-50 text-brand-800' : 'border-border text-fg-muted')}>All types</Link>
            {(Object.keys(DEAL_TYPE_LABEL) as DealType[]).map((t) => (
              <Link key={t} href={href({ type: t })} className={cn('rounded-full border px-2.5 py-1', type === t ? 'border-primary bg-brand-50 text-brand-800' : 'border-border text-fg-muted')}>{DEAL_TYPE_LABEL[t]}</Link>
            ))}
          </nav>
          <form action="/app/deals" className="ml-auto">
            {status !== 'open' && <input type="hidden" name="status" value={status} />}
            {type && <input type="hidden" name="type" value={type} />}
            <input name="q" defaultValue={q} placeholder="Search deals" aria-label="Search deals" className="h-9 w-56 rounded-sm border border-border bg-surface px-3 text-ui" />
          </form>
        </div>
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-ui" data-testid="deals-table">
            <thead className="border-b border-border text-left text-caption text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Deal</th>
                <th className="px-3 py-2 font-medium">Client</th>
                <th className="px-3 py-2 font-medium">Stage</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                <th className="px-3 py-2 text-right font-medium">Last offer</th>
                <th className="px-3 py-2 font-medium">Documents</th>
                <th className="px-3 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Close by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const rent = isRentDeal(r.dealType);
                const money = (p: number | null) => (p ? `${formatINRCompact(p)}${rent ? '/mo' : ''}` : '');
                return (
                  <tr key={r.id} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised">
                    <td className="px-3 py-2">
                      <Link href={`/app/deals/${r.code}`} className="font-medium text-fg hover:text-primary" data-testid="deal-link">{r.code}</Link>
                      <div className="max-w-64 truncate text-caption text-fg-muted">{DEAL_TYPE_LABEL[r.dealType]}, {r.title}</div>
                    </td>
                    <td className="px-3 py-2">{r.clientName}</td>
                    <td className="px-3 py-2">
                      <Badge variant={r.status === 'won' ? 'success' : r.status === 'lost' ? 'danger' : 'neutral'}>{r.stageName}</Badge>
                      {r.openOffer && <Badge variant="warning" className="ml-1">Offer waiting</Badge>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(r.valuePaise)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(r.lastOfferPaise)}</td>
                    <td className="px-3 py-2 tabular-nums">{r.checklistDone} of {r.checklistTotal}</td>
                    <td className="px-3 py-2">{r.agentName ?? ''}</td>
                    <td className="px-3 py-2 tabular-nums">{r.expectedCloseDate ? formatDate(r.expectedCloseDate) : ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && <p className="p-6 text-center text-ui text-fg-muted">No deals here yet. Open one from a lead that is negotiating.</p>}
        </div>
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-40" /><Skeleton className="h-10 w-full" /><Skeleton className="h-64 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
