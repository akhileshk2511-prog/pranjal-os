import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can, scopeFor } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { WalkInsDesk } from '@/modules/walkins/components/desk';
import { areaChips, deskAgents, todayLog } from '@/modules/walkins/queries';

export const metadata: Metadata = { title: 'Walk-ins' };

async function Body() {
  const session = await requireSession();
  const scope = scopeFor(session, 'walk_ins', 'view');
  if (!scope) return <NoAccess what="Walk-ins" />;
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const rows = await todayLog(tx, { scope, userId: session.userId, branchId: session.branchId });
    const agents = await deskAgents(tx, session.branchId);
    const areas = await areaChips(tx, 16);
    return { rows, agents, areas };
  });
  return (
    <WalkInsDesk
      orgId={session.orgId}
      rows={data.rows}
      agents={data.agents}
      areas={data.areas}
      canCreate={can(session, 'walk_ins', 'create')}
      canEdit={can(session, 'walk_ins', 'edit')}
      canPickAgent={session.roleKey === 'front_desk' || can(session, 'leads', 'assign')}
    />
  );
}

export default function Page() {
  return (
    <>
      <PageHeader title="Walk-ins" description="Today's visitors, who is with whom, and a 20 second quick add." />
      <Suspense
        fallback={
          <div className="grid gap-4 px-4 md:px-6 lg:grid-cols-[minmax(0,26rem)_1fr]" aria-busy="true">
            <Skeleton className="h-[32rem]" />
            <Skeleton className="h-[32rem]" />
          </div>
        }
      >
        <Body />
      </Suspense>
    </>
  );
}
