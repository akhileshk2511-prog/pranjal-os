import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LlmError } from '@/integrations/llm';
import { requireSession } from '@/lib/auth';
import { describeNlQuery } from '@/modules/ai/nl-search/parse';
import { runNlSearch } from '@/modules/ai/nl-search/service';
import { looksLikeReport, runNlReport } from '@/modules/ai/nl-reports/service';
import { ReportResultView, SearchResults, Understood } from '@/modules/ai/nl-search/components/ask-results';

export const metadata: Metadata = { title: 'Ask' };

type SP = Promise<{ q?: string; as?: string }>;

const EXAMPLES = [
  '2 bhk on rent in Lokhandwala under 80k, furnished',
  'resale flats in Andheri West between 2 and 3 cr',
  'hot leads with no activity for 7 days',
  'my new rent leads this week',
  'leads by source this month with conversion',
  'site visits by agent last month',
];

async function Results({ searchParams }: { searchParams: SP }) {
  const [sp, session] = await Promise.all([searchParams, requireSession()]);
  const q = (sp.q ?? '').trim().slice(0, 300);
  if (!q) {
    return (
      <div className="grid gap-2" data-testid="ask-examples">
        <p className="text-ui text-fg-muted">Try one of these:</p>
        <ul className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <li key={e}>
              <Link href={`/app/ask?q=${encodeURIComponent(e)}`} className="inline-block rounded-full border border-border px-3 py-1 text-ui hover:bg-neutral-50">{e}</Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  const wantsReport = sp.as === 'report' || (sp.as !== 'search' && looksLikeReport(q));
  let outcome: { kind: 'report'; r: Awaited<ReturnType<typeof runNlReport>> } | { kind: 'search'; r: Awaited<ReturnType<typeof runNlSearch>> } | { kind: 'error'; message: string };
  try {
    outcome = wantsReport ? { kind: 'report', r: await runNlReport(session, q) } : { kind: 'search', r: await runNlSearch(session, q) };
  } catch (err) {
    if (!(err instanceof LlmError)) throw err;
    outcome = { kind: 'error', message: err.message };
  }
  if (outcome.kind === 'error') return <p className="text-ui text-danger-text">{outcome.message}</p>;
  if (outcome.kind === 'report') {
    const r = outcome.r;
    const chips = [
      { key: 'object', label: r.draft.title },
      ...r.definition.filters.map((f) => ({ key: `f:${f.field}`, label: `${f.field} is ${f.value}` })),
      { key: 'preset', label: r.draft.preset === '30d' ? 'Last 30 days' : r.draft.preset },
    ];
    return (
      <div className="grid gap-4">
        <Understood chips={chips} provider={r.provider} fallback={r.fallback} />
        <ReportResultView r={r} />
        <p className="text-caption text-fg-muted">
          Wanted records instead? <Link className="text-primary hover:underline" href={`/app/ask?q=${encodeURIComponent(q)}&as=search`}>Search instead</Link>
        </p>
      </div>
    );
  }
  const r = outcome.r;
  return (
    <div className="grid gap-4">
      <Understood chips={describeNlQuery(r.query)} provider={r.provider} fallback={r.fallback} ms={r.ms} />
      <SearchResults r={r} />
      <p className="text-caption text-fg-muted">
        Wanted numbers? <Link className="text-primary hover:underline" href={`/app/ask?q=${encodeURIComponent(q)}&as=report`}>Make it a report</Link>
      </p>
    </div>
  );
}

async function SearchBox({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <form action="/app/ask" method="get" role="search" className="flex gap-2">
      <label htmlFor="ask-q" className="sr-only">Ask in plain words</label>
      <Input id="ask-q" name="q" defaultValue={sp.q ?? ''} placeholder="Ask in plain words, for example 2 bhk on rent in Lokhandwala under 80k" maxLength={300} autoComplete="off" autoFocus data-testid="ask-input" />
      <Button type="submit"><Sparkles className="size-4" aria-hidden />Ask</Button>
    </form>
  );
}

export default function AskPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader title="Ask" description="Search listings and leads, or ask for numbers, in plain words. You see only what you already have access to." />
      <div className="grid gap-5 px-4 pb-10 md:px-6">
        <Suspense fallback={<Skeleton className="h-10 w-full" />}>
          <SearchBox searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<div className="grid gap-2"><Skeleton className="h-6 w-80" /><Skeleton className="h-64 w-full" /></div>}>
          <Results searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
