import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { calendarItems } from '@/modules/pipelines/queries';
import { rangeFor } from '@/modules/pipelines/calendar-range';
import { CalendarView } from '@/modules/pipelines/components/calendar';

export const metadata: Metadata = { title: 'Calendar' };

async function Body() {
  const session = await requireSession();
  const now = new Date();
  const { from, to } = rangeFor('month', now);
  // Widen by a day each side so the browser's time zone never misses an edge item.
  const items = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) =>
    calendarItems(tx, session, new Date(+from - 864e5).toISOString(), new Date(+to + 864e5).toISOString(), false),
  );
  return <CalendarView initialItems={items} initialAnchor={now.toISOString()} initialView="month" />;
}

export default function Page() {
  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <PageHeader title="Calendar" description="Tasks, site visits and follow-ups. Drag an item to reschedule it." />
      <Suspense fallback={<div className="px-4 md:px-6"><Skeleton className="h-[70dvh] w-full" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
