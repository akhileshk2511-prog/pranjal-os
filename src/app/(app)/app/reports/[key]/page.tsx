import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { REPORT_BY_KEY } from '@/modules/reports/catalog';
import { ReportScreen } from '@/modules/reports/components/report-screen';
import { recipientOptions } from '@/modules/reports/queries';
import { isPreset } from '@/modules/reports/range';
import { canExportReport, filterOptions, runReport } from '@/modules/reports/run';

type Params = Promise<{ key: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { key } = await params;
  return { title: REPORT_BY_KEY.get(key)?.name ?? 'Report' };
}

async function Body({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ key }, sp, s] = await Promise.all([params, searchParams, requireSession()]);
  const def = REPORT_BY_KEY.get(key);
  if (!def) notFound();
  const p = { preset: one(sp.preset), from: one(sp.from), to: one(sp.to), agent: one(sp.agent), source: one(sp.source), project: one(sp.project) };
  const result = await runReport(s, key, p);
  if (!result) notFound();
  const canSchedule = can(s, 'reports', 'export');
  const [options, people] = await Promise.all([
    def.filters.length ? filterOptions(s) : Promise.resolve({ agents: [], sources: [], projects: [] }),
    canSchedule ? recipientOptions(s) : Promise.resolve([]),
  ]);
  const preset = isPreset(p.preset) ? p.preset : p.from && p.to ? 'custom' : '30d';
  return (
    <ReportScreen
      result={result}
      base={`/app/reports/${key}`}
      state={{ preset, from: result.from, to: result.to, agent: p.agent, source: p.source, project: p.project }}
      usesDates={def.usesDates}
      filters={def.filters}
      options={options}
      exportQuery={{ key }}
      canExport={canExportReport(s, def.module, !!def.owner)}
      schedule={canSchedule ? { reportKey: key, people, meId: s.userId } : null}
    />
  );
}

export default function Page({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<div className="grid gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-64" /><Skeleton className="h-9 w-96" /><Skeleton className="h-72 w-full" /></div>}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}
