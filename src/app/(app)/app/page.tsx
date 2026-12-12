import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { CheckCircle2, Circle } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Kbd } from '@/components/ui/kbd';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { MyDayWidget, tasksDueValue } from '@/modules/tasks/components/my-day-widget';
import { BriefingCard } from '@/modules/ai/briefing/components/briefing-card';
import { myDayStats, setupProgress, type DayStat } from '@/modules/myday/stats';
import { formatCount } from '@/lib/format';

export const metadata: Metadata = { title: 'My day' };

function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(now));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

async function Greeting() {
  const session = await requireSession();
  // Content editors only work on the website (M12): their home is the pages list.
  if (session.roleKey === 'content_editor') redirect('/app/cms/pages');
  const now = new Date();
  const first = session.fullName.split(' ')[0] ?? session.fullName;
  return (
    <PageHeader
      title={`${greeting(now)}, ${first}`}
      description={`${formatDate(now)}. ${session.roleName} at ${session.orgName}.`}
    />
  );
}

function statHint(s: DayStat, noun: string): string {
  return `${formatCount(s.yesterday)} ${noun} yesterday`;
}

async function TodayTiles() {
  const session = await requireSession();
  const s = await myDayStats(session);
  return (
    <>
      {s.newLeads.value !== null ? (
        <Link href="/app/leads" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2">
          <StatTile label="New leads today" value={formatCount(s.newLeads.value)} hint={statHint(s.newLeads, 'new')} />
        </Link>
      ) : null}
      {s.calls.value !== null ? (
        <Link href="/app/calls" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2">
          <StatTile label="Calls made today" value={formatCount(s.calls.value)} hint={statHint(s.calls, 'made')} />
        </Link>
      ) : null}
      {s.visits.value !== null ? (
        <Link href="/app/visits" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2">
          <StatTile label="Visits today" value={formatCount(s.visits.value)} hint={statHint(s.visits, 'booked')} />
        </Link>
      ) : null}
    </>
  );
}

async function TasksDueTile() {
  return <StatTile label="Tasks due" value={String(await tasksDueValue())} hint="Today and overdue" />;
}

async function GettingStarted() {
  const session = await requireSession();
  const p = await setupProgress(session);
  const items = [
    { label: 'Sign in to Pranjal OS', done: true, href: undefined },
    { label: 'Add your first listing', done: p.hasListing, href: '/app/listings' },
    { label: 'Publish a listing to the website', done: p.hasPublishedListing, href: '/app/listings' },
    { label: 'Capture a lead and see it on the board', done: p.hasLead, href: '/app/pipeline' },
    { label: 'Book a site visit', done: p.hasVisit, href: '/app/visits' },
    { label: 'Try the command palette with Ctrl K', done: false, href: undefined },
  ];
  return (
    <ul className="flex flex-col gap-2">
      {items.map((c) => (
        <li key={c.label} className="flex items-center gap-2 text-ui">
          {c.done ? <CheckCircle2 className="size-4 text-success" aria-label="Done" /> : <Circle className="size-4 text-neutral-300" aria-label="Not done" />}
          {c.href && !c.done ? (
            <Link href={c.href} className="text-fg underline-offset-2 hover:underline">{c.label}</Link>
          ) : (
            <span className={c.done ? 'text-fg-muted line-through' : 'text-fg'}>{c.label}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function MyDayPage() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense
        fallback={
          <div className="px-4 pt-6 pb-4 md:px-6">
            <Skeleton className="h-8 w-72" />
            <Skeleton className="mt-2 h-4 w-56" />
          </div>
        }
      >
        <Greeting />
      </Suspense>
      <section aria-label="Today at a glance" className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4 md:px-6">
        <Suspense
          fallback={
            <>
              <StatTile label="New leads today" />
              <StatTile label="Calls made today" />
              <StatTile label="Visits today" />
            </>
          }
        >
          <TodayTiles />
        </Suspense>
        <Suspense fallback={<StatTile label="Tasks due" />}>
          <TasksDueTile />
        </Suspense>
      </section>
      <div className="grid gap-4 px-4 py-6 md:grid-cols-3 md:px-6">
        <Suspense fallback={<Skeleton className="h-32 w-full md:col-span-3" />}>
          <BriefingCard />
        </Suspense>
        <div className="md:col-span-2">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <MyDayWidget />
          </Suspense>
        </div>
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle>Getting started</CardTitle>
            <CardDescription>A short checklist that ticks itself off as your team starts using Pranjal OS.</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<Skeleton className="h-32 w-full" />}>
              <GettingStarted />
            </Suspense>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Work faster</CardTitle>
            <CardDescription>Keyboard first, like your best tools.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-ui">
            <div className="flex items-center justify-between">
              Command palette
              <span className="flex gap-1"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
            </div>
            <div className="flex items-center justify-between">
              Go to Leads
              <span className="flex gap-1"><Kbd>G</Kbd><Kbd>L</Kbd></span>
            </div>
            <div className="flex items-center justify-between">
              All shortcuts
              <Kbd>?</Kbd>
            </div>
            <Link href="/app/help/shortcuts" className="mt-1 text-primary underline-offset-4 hover:underline">
              View the full list
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
