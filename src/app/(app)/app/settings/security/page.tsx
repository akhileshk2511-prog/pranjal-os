import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { listAllUserSessions, listMySessions } from '@/modules/admin/sessions';
import { MySessions, TeamSessions } from './security-client';

export const metadata: Metadata = { title: 'Security and sessions' };

async function Content() {
  const session = await requireSession();
  const isDirector = (session.isSuperAdmin || session.roleKey === 'director') && can(session, 'users', 'edit');
  const [mine, all] = await Promise.all([listMySessions(), isDirector ? listAllUserSessions() : Promise.resolve(null)]);
  return (
    <div className="space-y-10 px-4 pb-10 md:px-6">
      <MySessions sessions={mine} />
      {all ? <TeamSessions users={all} /> : null}
    </div>
  );
}

export default function SecurityPage() {
  return (
    <>
      <PageHeader title="Security and sessions" description="See where you are signed in and sign out devices you do not recognise." />
      <Suspense
        fallback={
          <div className="space-y-2 px-4 md:px-6">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        }
      >
        <Content />
      </Suspense>
    </>
  );
}
