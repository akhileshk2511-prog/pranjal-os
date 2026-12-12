import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { SchedulesList } from '@/modules/reports/components/schedules-list';
import { listSchedules } from '@/modules/reports/queries';

export const metadata: Metadata = { title: 'Scheduled reports' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'reports', 'view')) notFound();
  const rows = await listSchedules(s);
  return (
    <>
      <PageHeader title="Scheduled reports" description="Reports that arrive by email or WhatsApp on a timetable. In development they go to the dev mailbox and the WhatsApp mock." />
      <div className="px-4 pb-10 md:px-6">
        <SchedulesList rows={rows} />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="grid gap-3 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-40 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
