import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can, scopeFor } from '@/lib/rbac';
import { NoAccess, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { simulatorAllowed } from '@/modules/messaging/actions';
import { InboxClient } from '@/modules/messaging/components/inbox-client';
import { assignableUsers, inboxCounts, listCannedReplies, listConversations } from '@/modules/messaging/queries';
import type { InboxFilter } from '@/modules/messaging/types';

export const metadata: Metadata = { title: 'Inbox' };

async function Body({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireSession();
  if (!can(session, 'inbox', 'view')) return <NoAccess what="Inbox" />;
  const sp = await searchParams;
  const ownScope = scopeFor(session, 'inbox', 'view') === 'own';
  const view = typeof sp.view === 'string' && ['mine', 'unassigned', 'all', 'closed'].includes(sp.view) ? (sp.view as InboxFilter['view']) : ownScope ? 'mine' : 'all';
  const filter: InboxFilter = { view };
  const [data, sim] = await Promise.all([
    withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
      const [page, counts, canned, users] = await Promise.all([listConversations(tx, session, filter), inboxCounts(tx, session), listCannedReplies(tx), assignableUsers(tx)]);
      return { page, counts, canned, users };
    }),
    simulatorAllowed(),
  ]);
  const c = typeof sp.c === 'string' && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;
  return (
    <InboxClient
      orgId={session.orgId}
      me={session.userId}
      ownScope={ownScope}
      initialFilter={filter}
      initial={{ items: data.page.items, nextCursor: data.page.nextCursor, counts: data.counts }}
      initialSelected={c}
      canned={data.canned}
      users={data.users}
      simulator={sim}
    />
  );
}

export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
