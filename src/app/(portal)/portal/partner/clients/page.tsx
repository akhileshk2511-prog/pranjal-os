import { Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { requirePortalSession } from '@/modules/portal/auth';
import { RegisterForm } from '@/modules/portal/partner/components/register-form';
import { PartnerFrame } from '@/modules/portal/partner/frame';
import { registerTargets, registrations } from '@/modules/portal/partner/queries';
import { daysLeft, OUTCOME_LABEL, PROTECTION_DAYS } from '@/modules/portal/partner/service';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';

export const metadata = { title: 'Clients' };

const TONE = { accepted: 'success', converted: 'brand', duplicate: 'warning', rejected: 'danger', expired: 'neutral', submitted: 'info' } as const;

async function Body({ searchParams }: { searchParams: Promise<{ listing?: string }> }) {
  const s = await requirePortalSession('partner');
  const sp = await searchParams;
  const [targets, regs] = await Promise.all([registerTargets(s), registrations(s)]);
  const now = new Date();
  return (
    <PartnerFrame session={s} active="/portal/partner/clients">
      <h1 className="mb-1 font-display text-h2 font-bold">Clients</h1>
      <p className="mb-3 text-ui text-fg-muted">
        Register a client before you bring them. The first partner to register a client keeps them for {PROTECTION_DAYS} days, and the window renews when they visit or book.
      </p>
      <RegisterForm projects={targets.projects} defaultListing={typeof sp.listing === 'string' ? sp.listing.slice(0, 40) : undefined} />
      <h2 className="mt-6 mb-2 font-display text-h4 font-semibold">Your registrations</h2>
      {regs.length ? (
        <ul className="space-y-2" data-testid="registration-list">
          {regs.map((r) => {
            const left = r.outcome === 'accepted' ? daysLeft(r.protectionUntil, now) : null;
            return (
              <li key={r.id} className="rounded-md border border-border bg-surface p-3 text-ui" data-testid="registration-row" data-outcome={r.outcome}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{r.clientName}</div>
                    <div className="text-caption text-fg-muted">{[r.phoneMasked, r.target, `registered ${formatDate(r.createdAt)}`].filter(Boolean).join(', ')}</div>
                  </div>
                  <Badge variant={TONE[r.outcome]}>{OUTCOME_LABEL[r.outcome]}</Badge>
                </div>
                {left !== null ? <div className="mt-1 text-caption text-fg-muted">{left} days of protection left</div> : null}
                {r.outcome === 'duplicate' && r.note ? <div className="mt-1 text-caption text-fg-muted">{r.note}</div> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed border-border bg-surface p-4 text-ui text-fg-muted">No clients registered yet.</p>
      )}
    </PartnerFrame>
  );
}

export default function PartnerClientsPage(props: PageProps<'/portal/partner/clients'>) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body searchParams={props.searchParams as Promise<{ listing?: string }>} />
    </Suspense>
  );
}
