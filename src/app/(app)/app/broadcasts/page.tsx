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
import { listBroadcasts } from '@/modules/broadcasts/service';

export const metadata: Metadata = { title: 'Broadcasts' };

const TONE = { completed: 'success', sending: 'info', scheduled: 'warning', draft: 'neutral', cancelled: 'danger', failed: 'danger' } as const;

async function Body() {
  const session = await requireSession();
  if (!can(session, 'broadcasts', 'view')) return <NoAccess what="Broadcasts" />;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listBroadcasts(tx));
  if (!rows.length) return <EmptyState title="No broadcasts yet" description="Send an approved WhatsApp or SMS template to a filtered audience. Opted-out and DND numbers are skipped for you." />;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="broadcast-list">
      {rows.map((b) => (
        <li key={b.id}>
          <Link href={`/app/broadcasts/${b.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-surface-raised">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{b.name}</span>
                <Badge variant={TONE[b.status as keyof typeof TONE] ?? 'neutral'}>{b.status}</Badge>
                <Badge variant="neutral">{b.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}</Badge>
              </div>
              <p className="text-caption text-fg-muted">
                {b.templateName ?? 'No template'}, created {formatDate(b.createdAt)}
              </p>
            </div>
            <p className="text-ui-sm tabular-nums text-fg-muted">
              {b.stats.sent.toLocaleString('en-IN')} sent, {b.stats.read.toLocaleString('en-IN')} read, {b.stats.optedOut.toLocaleString('en-IN')} skipped of {b.stats.total.toLocaleString('en-IN')}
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
      <Link href="/app/broadcasts/new">
        <Plus aria-hidden /> New broadcast
      </Link>
    </Button>
  );
}

export default function Page() {
  return (
    <>
      <PageHeader
        title="Broadcasts"
        description="Approved templates to a chosen audience, with consent and opt-out checks before every send."
        actions={
          <Suspense fallback={null}>
            <Actions />
          </Suspense>
        }
      />
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </div>
    </>
  );
}
