import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { ReportBuilder, type BuilderInitial } from '@/modules/reports/components/builder';
import { customDefinitionSchema, ENTITIES, entityOption } from '@/modules/reports/custom';
import { getSavedReportTx, reportScope } from '@/modules/reports/run';

export const metadata: Metadata = { title: 'Custom report' };

type SP = Promise<{ edit?: string }>;

async function Body({ searchParams }: { searchParams: SP }) {
  const [sp, s] = await Promise.all([searchParams, requireSession()]);
  if (!can(s, 'reports', 'view')) notFound();
  const entities = ENTITIES.filter((e) => reportScope(s, e.module, true) !== null).map(entityOption);
  if (!entities.length) notFound();
  const first = entities[0]!;
  let initial: BuilderInitial = {
    id: null, name: '', visibility: 'private',
    definition: { object: first.key, mode: 'summary', groupBy: [first.dims[0]!.key], measures: [first.measures[0]!.key], fields: first.fields.slice(0, 3).map((f) => f.key), filters: [], chart: 'bar' },
  };
  if (sp.edit) {
    const saved = await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => getSavedReportTx(tx, s, sp.edit!));
    const parsed = saved && saved.ownerUserId === s.userId ? customDefinitionSchema.safeParse(saved.definition) : null;
    if (!saved || !parsed?.success) notFound();
    initial = { id: saved.id, name: saved.name, visibility: saved.visibility === 'org' ? 'org' : 'private', definition: parsed.data };
  }
  return (
    <>
      <PageHeader title={initial.id ? `Edit ${initial.name}` : 'New custom report'} description="Group, count and filter your data your way. Only data you can already see is included." />
      <div className="px-4 pb-10 md:px-6">
        <ReportBuilder entities={entities} initial={initial} canShare={can(s, 'reports', 'export')} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="grid gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-64" /><Skeleton className="h-96 w-full" /></div>}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
