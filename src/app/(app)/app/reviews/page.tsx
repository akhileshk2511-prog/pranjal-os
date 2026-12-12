import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatCount, formatDate } from '@/lib/format';
import { can } from '@/lib/rbac';
import { Section } from '@/modules/bookings/components/bits';
import { AskReviewButton, GoogleReviewLinkForm } from '@/modules/reviews/components/reviews-actions';
import { reviewsOverview } from '@/modules/reviews/queries';
import { monthLabel } from '@/modules/reviews/rules';

export const metadata: Metadata = { title: 'Reviews' };

async function Body() {
  const s = await requireSession();
  if (!can(s, 'campaigns', 'view')) notFound();
  const r = await reviewsOverview(s);
  const canSend = can(s, 'campaigns', 'create');
  const canSettings = can(s, 'settings', 'edit');
  const maxAbs = Math.max(100, ...r.trend.map((t) => Math.abs(t.nps)));
  return (
    <>
      <PageHeader
        title="Reviews and feedback"
        description={
          <>
            What clients told us after visits and deals, and happy clients to ask for a Google review. Surveys are sent from{' '}
            <Link className="underline" href="/app/marketing/nps">NPS</Link>.
          </>
        }
      />
      <div className="grid gap-6 px-4 pb-8 md:px-6">
        <div className="grid gap-3 sm:grid-cols-4" data-testid="review-tiles">
          <StatTile label="NPS, last 90 days" value={r.nps == null ? 'No answers yet' : String(r.nps)} hint={`${formatCount(r.answered)} answers`} />
          <StatTile label="Promoters" value={formatCount(r.promoters)} hint={`${formatCount(r.detractors)} detractors`} />
          <StatTile label="Visit interest" value={r.visitInterestAvg == null ? 'No feedback yet' : `${r.visitInterestAvg.toLocaleString('en-IN')} of 5`} hint={`${formatCount(r.visitFeedbackCount)} visit notes, 90 days`} />
          <StatTile label="Google review requests" value={formatCount(r.reviewRequests)} hint="Sent on WhatsApp" />
        </div>

        <Section title="NPS by month" testId="nps-trend">
          {r.trend.length === 0 ? (
            <p className="text-ui text-fg-muted">No survey answers in the last 12 months.</p>
          ) : (
            <ul className="grid gap-2">
              {r.trend.map((t) => (
                <li key={t.month} className="grid grid-cols-[6rem_1fr_6rem] items-center gap-3 text-ui-sm">
                  <span className="text-fg-muted">{monthLabel(t.month)}</span>
                  <span className="relative h-3 rounded-full bg-canvas-alt" aria-hidden>
                    <span
                      className={`absolute inset-y-0 left-0 rounded-full ${t.nps >= 0 ? 'bg-success' : 'bg-danger'}`}
                      style={{ width: `${Math.max(2, (Math.abs(t.nps) / maxAbs) * 100)}%` }}
                    />
                  </span>
                  <span className="tnum text-right">
                    {t.nps} <span className="text-fg-muted">({formatCount(t.responses)})</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Ask happy clients for a Google review" testId="review-promoters">
          <div className="grid gap-4">
            {canSettings ? <GoogleReviewLinkForm initial={r.googleReviewUrl} /> : null}
            {!r.googleReviewUrl ? (
              <p className="text-ui text-fg-muted">Add the review link from your Google Business Profile to start asking.</p>
            ) : null}
            {r.promotersToAsk.length === 0 ? (
              <p className="text-ui text-fg-muted">No clients have scored 9 or 10 yet.</p>
            ) : (
              <ul className="grid gap-2">
                {r.promotersToAsk.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2" data-testid="promoter-row">
                    <div className="min-w-0">
                      <div className="font-medium">
                        {p.contactName} <span className="tnum text-fg-muted">scored {p.score}</span>
                      </div>
                      <div className="text-caption text-fg-muted">
                        {p.leadCode ? <Link className="hover:underline" href={`/app/leads/${p.leadCode}`}>{p.leadCode}</Link> : 'No lead'} · {formatDate(p.submittedAt)}
                        {p.comment ? ` · "${p.comment}"` : ''}
                      </div>
                    </div>
                    {p.reviewRequestedAt ? (
                      <span className="text-ui-sm text-fg-muted" data-testid="review-asked">Asked {formatDate(p.reviewRequestedAt)}</span>
                    ) : canSend ? (
                      <AskReviewButton feedbackId={p.id} disabled={!r.googleReviewUrl} />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>

        <Section title="What clients said" testId="review-comments">
          {r.comments.length === 0 ? (
            <p className="text-ui text-fg-muted">No comments yet.</p>
          ) : (
            <ul className="grid gap-3">
              {r.comments.map((c) => (
                <li key={`${c.source}-${c.id}`} className="border-b border-border pb-3 last:border-0">
                  <div className="text-ui-sm text-fg-muted">
                    {c.source === 'nps' ? `NPS ${c.score ?? ''}` : `Site visit, interest ${c.score ?? 'not rated'} of 5`} · {c.contactName}
                    {c.leadCode ? <> · <Link className="hover:underline" href={`/app/leads/${c.leadCode}`}>{c.leadCode}</Link></> : null} · {formatDate(c.at)}
                  </div>
                  <p className="mt-1 text-ui">{c.text}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>
      <Body />
    </Suspense>
  );
}
