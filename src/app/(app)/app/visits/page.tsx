import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { scopeFor } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { VisitsAgenda } from '@/modules/visits/components/visits-agenda';
import { istDayBounds, istToday, listVisits } from '@/modules/visits/queries';

export const metadata: Metadata = { title: 'Site visits' };

type SP = Promise<{ who?: string; when?: string; new?: string }>;

const tab = (on: boolean) => cn('rounded-xs px-3 py-1', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const scope = scopeFor(session, 'visits', 'view');
  const canTeam = scope === 'team' || scope === 'branch' || scope === 'all';
  const who = canTeam && sp.who === 'team' ? 'team' : 'mine';
  const when = sp.when === 'past' ? 'past' : 'upcoming';
  const today = istDayBounds(istToday());
  const range = when === 'past' ? { from: new Date(today.from.getTime() - 30 * 86_400_000), to: today.from } : { from: today.from, to: new Date(today.from.getTime() + 15 * 86_400_000) };
  const visits = await listVisits(session, { ...range, who });
  const list = when === 'past' ? [...visits].reverse() : visits;
  const href = (w: 'mine' | 'team') => {
    const p = new URLSearchParams({ ...(w === 'team' ? { who: w } : {}), ...(when === 'past' ? { when } : {}) }).toString();
    return p ? `/app/visits?${p}` : '/app/visits';
  };
  return (
    <>
      <PageHeader
        title="Site visits"
        description="Book from a lead in two clicks (open the lead, press V). Reminders go out at 24 hours and 2 hours."
        actions={
          <>
            <Link href="/app/visits/route" className="rounded-md border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">Today&apos;s route</Link>
            {canTeam && (
              <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Whose visits">
                <Link href={href('mine')} aria-current={who === 'mine' ? 'page' : undefined} className={tab(who === 'mine')}>Mine</Link>
                <Link href={href('team')} aria-current={who === 'team' ? 'page' : undefined} className={tab(who === 'team')}>Team</Link>
              </nav>
            )}
          </>
        }
      />
      <div className="px-4 pb-8 md:px-6">
        {sp.new === '1' && (
          <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">
            Visits are booked from the lead so the right listings and slots are picked for you. <Link href="/app/leads" className="font-medium underline">Open a lead</Link> and press V.
          </p>
        )}
        <nav className="mb-4 flex w-fit rounded-sm border border-border p-0.5 text-ui" aria-label="Upcoming or past">
          <Link href={`/app/visits${who === 'team' ? '?who=team' : ''}`} aria-current={when === 'upcoming' ? 'page' : undefined} className={tab(when === 'upcoming')}>Upcoming</Link>
          <Link href={`/app/visits?${new URLSearchParams({ ...(who === 'team' ? { who } : {}), when: 'past' })}`} aria-current={when === 'past' ? 'page' : undefined} className={tab(when === 'past')}>Past 30 days</Link>
        </nav>
        <VisitsAgenda visits={list} showAgent={who === 'team'} empty={when === 'past' ? 'No visits in the last 30 days.' : 'No visits booked for the next two weeks.'} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Suspense
        fallback={
          <div className="flex flex-col gap-2 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
