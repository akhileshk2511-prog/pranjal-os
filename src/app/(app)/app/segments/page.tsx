import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { formatCount, formatRelative } from '@/lib/format';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { describeDefinition } from '@/modules/segments/definition';
import { listSegments, segmentOptions } from '@/modules/segments/queries';

export const metadata: Metadata = { title: 'Segments' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'segments', 'view')) return <NoAccess what="Segments" />;
  const { rows, names } = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const [rows, o] = await Promise.all([listSegments(tx), segmentOptions(tx)]);
    return { rows, names: Object.fromEntries(Object.values(o).flat().map((x) => [x.id, x.name])) };
  });
  return (
    <>
      <PageHeader
        title="Segments"
        description="Saved lists of leads that keep themselves up to date. Use them for broadcasts and automations."
        actions={can(session, 'segments', 'create') ? <Button asChild data-testid="new-segment"><Link href="/app/segments/new">New segment</Link></Button> : undefined}
      />
      <div className="px-4 pb-8 md:px-6">
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full text-ui" data-testid="segment-table">
            <thead className="border-b border-border text-left text-caption text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Segment</th>
                <th className="px-3 py-2 text-right font-medium">Contacts</th>
                <th className="px-3 py-2 font-medium">Used by</th>
                <th className="px-3 py-2 font-medium">Counted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0 hover:bg-neutral-50 dark:hover:bg-surface-raised" data-testid="segment-row">
                  <td className="px-3 py-2">
                    <Link href={`/app/segments/${r.id}`} className="font-medium text-fg hover:text-primary">{r.name}</Link>
                    <div className="max-w-xl truncate text-caption text-fg-muted">{r.managed ? 'Managed by another module, members kept there' : describeDefinition(r.definition, names)}</div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatCount(r.memberCount)}</td>
                  <td className="px-3 py-2">{r.usedBy ? <Badge variant="brand">{r.usedBy} {r.usedBy === 1 ? 'automation' : 'automations'}</Badge> : null}</td>
                  <td className="px-3 py-2 text-caption text-fg-muted">{r.lastComputedAt ? formatRelative(r.lastComputedAt) : 'Not yet'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="p-6 text-center text-ui text-fg-muted">No segments yet.</p>}
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <Suspense fallback={<div className="flex flex-col gap-2 px-4 pt-6 md:px-6"><Skeleton className="h-8 w-40" /><Skeleton className="h-64 w-full" /></div>}>
        <Body />
      </Suspense>
    </div>
  );
}
