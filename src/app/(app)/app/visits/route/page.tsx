import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { scopeFor } from '@/lib/rbac';
import { DayRoute } from '@/modules/visits/components/day-route';
import { dayRoute, istToday } from '@/modules/visits/queries';

export const metadata: Metadata = { title: 'Visit route' };

type SP = Promise<{ date?: string; agent?: string }>;

function shift(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : istToday();
  const scope = scopeFor(session, 'visits', 'view');
  const agentId = scope && scope !== 'own' && sp.agent && /^[0-9a-f-]{36}$/i.test(sp.agent) ? sp.agent : session.userId;
  const route = await dayRoute(session, date, agentId);
  const q = (d: string) => `/app/visits/route?date=${d}${agentId !== session.userId ? `&agent=${agentId}` : ''}`;
  const label = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  return (
    <>
      <PageHeader
        title="Visit route"
        description={`${label}${route.agent.name ? ` · ${route.agent.name}` : ''} · ${route.stops.length} ${route.stops.length === 1 ? 'visit' : 'visits'}`}
        actions={
          <nav className="flex gap-1 text-ui" aria-label="Day">
            <Link href={q(shift(date, -1))} className="rounded-md border border-border px-3 py-1.5 hover:bg-neutral-50">Previous day</Link>
            <Link href={q(istToday())} className="rounded-md border border-border px-3 py-1.5 hover:bg-neutral-50">Today</Link>
            <Link href={q(shift(date, 1))} className="rounded-md border border-border px-3 py-1.5 hover:bg-neutral-50">Next day</Link>
          </nav>
        }
      />
      <div className="px-4 pb-8 md:px-6">
        <DayRoute route={route} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="px-4 pt-6 md:px-6"><Skeleton className="h-8 w-40" /><Skeleton className="mt-4 h-96 w-full" /></div>}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
