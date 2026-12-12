import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Plus } from 'lucide-react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { listEmailCampaigns } from '@/modules/email-campaigns/queries';

export const metadata: Metadata = { title: 'Email campaigns' };

const TONE = { completed: 'success', sending: 'info', scheduled: 'warning', draft: 'neutral', cancelled: 'danger', failed: 'danger' } as const;

async function Body() {
  const session = await requireSession();
  if (!can(session, 'broadcasts', 'view')) return <NoAccess what="Email campaigns" />;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listEmailCampaigns(tx));
  if (!rows.length) return <EmptyState title="No email campaigns yet" description="Send new listings to buyers and tenants who opted in to email. Unsubscribe links are added for you." />;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
      {rows.map((c) => (
        <li key={c.id}>
          <Link href={`/app/email-campaigns/${c.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-surface-raised">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{c.name}</span>
                <Badge variant={TONE[c.status]}>{c.status}</Badge>
              </div>
              <p className="truncate text-caption text-fg-muted">
                {c.subject}, created {formatDate(c.createdAt)}
              </p>
            </div>
            <p className="text-ui-sm tabular-nums text-fg-muted">
              {(c.stats.sent ?? 0).toLocaleString('en-IN')} sent, {(c.stats.opened ?? 0).toLocaleString('en-IN')} opened, {(c.stats.clicked ?? 0).toLocaleString('en-IN')} clicked
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Actions() {
  const session = await requireSession();
  if (!can(session, 'broadcasts', 'create')) return null;
  return (
    <Button asChild size="sm">
      <Link href="/app/email-campaigns/new">
        <Plus aria-hidden /> New email
      </Link>
    </Button>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader title="Email campaigns" description="Listing newsletters and announcements, with open and click tracking." actions={<Suspense fallback={null}><Actions /></Suspense>} />
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
