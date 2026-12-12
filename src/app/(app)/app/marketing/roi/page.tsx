import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatINR, formatINRCompact } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { SpendTools } from '@/modules/ad-spend/components/spend-tools';
import { roiLabel, RoiTable } from '@/modules/attribution/components/roi-table';
import { isModel, MODEL_LABEL, type AttributionModel } from '@/modules/attribution/models';
import { roiReport } from '@/modules/attribution/service';
import { istToday } from '@/modules/bookings/service';
import { campaignOptions } from '@/modules/budgets/queries';

export const metadata: Metadata = { title: 'Marketing ROI' };

type SP = Promise<{ model?: string; days?: string }>;
const pill = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');
const PERIODS = [30, 90, 180, 365] as const;

async function Body({ searchParams }: { searchParams: SP }) {
  const s = await requireSession();
  if (!can(s, 'ads', 'view')) notFound();
  const sp = await searchParams;
  const model: AttributionModel = isModel(sp.model) ? sp.model : 'position_based';
  const days = PERIODS.find((p) => String(p) === sp.days) ?? 90;
  const to = istToday();
  const from = new Date(new Date(`${to}T00:00:00Z`).getTime() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const [r, camps] = await Promise.all([roiReport(s, model, from, to), can(s, 'ads', 'create') ? campaignOptions(s) : Promise.resolve([])]);
  const t = r.totals;
  const href = (m: AttributionModel, d: number) => `/app/marketing/roi?model=${m}&days=${d}`;
  return (
    <>
      <PageHeader title="ROI and ad spend" description="Which channels and campaigns bring leads, visits and closures, and what each one costs. Brokerage counts the firm's earned commission." />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="flex flex-wrap gap-3">
          <nav className="flex w-fit flex-wrap rounded-sm border border-border p-0.5 text-ui" aria-label="Attribution model" data-testid="model-switch">
            {(Object.keys(MODEL_LABEL) as AttributionModel[]).map((m) => (
              <Link key={m} href={href(m, days)} aria-current={m === model ? 'page' : undefined} className={pill(m === model)}>{MODEL_LABEL[m]}</Link>
            ))}
          </nav>
          <nav className="flex w-fit rounded-sm border border-border p-0.5 text-ui" aria-label="Period">
            {PERIODS.map((d) => (
              <Link key={d} href={href(model, d)} aria-current={d === days ? 'page' : undefined} className={pill(d === days)}>{d === 365 ? '1 year' : `${d} days`}</Link>
            ))}
          </nav>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="roi-totals">
          <StatTile label="Ad spend" value={formatINRCompact(t.spendPaise)} />
          <StatTile label="Leads" value={t.leads.toLocaleString('en-IN')} hint={t.costPerLeadPaise ? `${formatINR(t.costPerLeadPaise)} each` : undefined} />
          <StatTile label="Site visits done" value={t.visits.toLocaleString('en-IN')} hint={t.costPerVisitPaise ? `${formatINR(t.costPerVisitPaise)} each` : undefined} />
          <StatTile label="Closures" value={t.bookings.toLocaleString('en-IN')} hint={t.costPerBookingPaise ? `${formatINR(t.costPerBookingPaise)} each` : undefined} />
          <StatTile label="Brokerage earned" value={formatINRCompact(t.revenuePaise)} />
          <StatTile label="Return on spend" value={roiLabel(t.roi)} />
        </div>
        <section className="grid gap-3">
          <h2 className="font-display text-h4 font-semibold">By channel</h2>
          <RoiTable rows={r.channels} keyLabel="Channel" testId="roi-channels" />
        </section>
        <section className="grid gap-3">
          <h2 className="font-display text-h4 font-semibold">By campaign</h2>
          <RoiTable rows={r.campaigns} keyLabel="Campaign" testId="roi-campaigns" />
        </section>
        {can(s, 'ads', 'create') ? <SpendTools today={to} campaigns={camps} /> : null}
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
