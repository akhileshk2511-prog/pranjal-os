import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { ReportScreen } from '@/modules/reports/components/report-screen';
import { ENTITY_BY_KEY } from '@/modules/reports/custom';
import { recipientOptions } from '@/modules/reports/queries';
import { isPreset } from '@/modules/reports/range';
import { canExportReport, filterOptions, runSaved } from '@/modules/reports/run';

export const metadata: Metadata = { title: 'Custom report' };

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

async function Body({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ id }, sp, s] = await Promise.all([params, searchParams, requireSession()]);
  if (!can(s, 'reports', 'view')) notFound();
  const p = { preset: one(sp.preset), from: one(sp.from), to: one(sp.to), agent: one(sp.agent) };
  const out = await runSaved(s, id, p);
  if (!out?.result) notFound();
  const { report, result } = out;
  const mod = ENTITY_BY_KEY.get(report.object)?.module;
  const canSchedule = can(s, 'reports', 'export');
  const [options, people] = await Promise.all([filterOptions(s), canSchedule ? recipientOptions(s) : Promise.resolve([])]);
  return (
    <ReportScreen
      result={result}
      base={`/app/reports/saved/${id}`}
      state={{ preset: isPreset(p.preset) ? p.preset : p.from && p.to ? 'custom' : '30d', from: result.from, to: result.to, agent: p.agent }}
      usesDates
      filters={['agent']}
      options={{ ...options, sources: [], projects: [] }}
      exportQuery={{ id }}
      canExport={!!mod && canExportReport(s, mod, true)}
      schedule={canSchedule ? { reportId: id, people, meId: s.userId } : null}
      extraActions={report.ownerUserId === s.userId ? <Link href={`/app/reports/custom?edit=${id}`} className={buttonVariants({ variant: 'ghost' })} data-testid="edit-report">Edit</Link> : null}
    />
  );
}

export default function Page({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<div className="grid gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-64" /><Skeleton className="h-72 w-full" /></div>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}
