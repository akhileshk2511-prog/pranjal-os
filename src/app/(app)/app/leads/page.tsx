import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { LeadsView } from '@/modules/leads/components/leads-view';
import { leadsPageData } from '@/modules/leads/queries';

export const metadata: Metadata = { title: 'Leads' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return <NoAccess what="Leads" />;
  const { page, options, orphans } = await leadsPageData(session, 1000);
  return (
    <LeadsView
      initial={page}
      options={options}
      orphanCount={orphans}
      currentUserId={session.userId}
      myTeamIds={session.teamIds}
      can={{
        create: can(session, 'leads', 'create'),
        edit: can(session, 'leads', 'edit'),
        assign: can(session, 'leads', 'assign'),
        export: can(session, 'leads', 'export'),
        import: can(session, 'leads', 'import'),
        mergeContacts: can(session, 'contacts', 'edit'),
      }}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={12} />}>
      <Body />
    </Suspense>
  );
}
