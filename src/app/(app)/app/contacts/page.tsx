import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { ContactsView } from '@/modules/contacts/components/contacts-view';
import { listContactsTx } from '@/modules/contacts/queries';

export const metadata: Metadata = { title: 'Contacts' };

async function Body() {
  const session = await requireSession();
  if (!can(session, 'contacts', 'view') && !can(session, 'leads', 'view')) return <NoAccess what="Contacts" />;
  const rows = await withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listContactsTx(tx, session));
  return <ContactsView rows={rows} canEdit={can(session, 'contacts', 'edit')} canExport={can(session, 'contacts', 'export')} />;
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton rows={12} />}>
      <Body />
    </Suspense>
  );
}
