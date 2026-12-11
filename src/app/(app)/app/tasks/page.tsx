import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { scopeFor } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { TaskList } from '@/modules/tasks/components/task-list';
import { assignableUsers, listTasks } from '@/modules/tasks/queries';

export const metadata: Metadata = { title: 'Tasks' };

async function Body({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const session = await requireSession();
  const scope = scopeFor(session, 'tasks', 'view');
  const canTeam = scope === 'team' || scope === 'branch' || scope === 'all';
  const who = canTeam && (await searchParams).who === 'team' ? 'team' : 'mine';
  const [tasks, assignees] = await Promise.all([listTasks(session, who), assignableUsers(session)]);
  return (
    <>
      <PageHeader
        title="Tasks"
        description="Callbacks, meetings, site visits and follow ups. Overdue first."
        actions={
          canTeam ? (
            <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Whose tasks">
              {(['mine', 'team'] as const).map((w) => (
                <Link
                  key={w}
                  href={w === 'mine' ? '/app/tasks' : '/app/tasks?who=team'}
                  aria-current={who === w ? 'page' : undefined}
                  className={cn('rounded-xs px-3 py-1', who === w ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}
                >
                  {w === 'mine' ? 'Mine' : 'Team'}
                </Link>
              ))}
            </nav>
          ) : null
        }
      />
      <div className="px-4 pb-8 md:px-6">
        <TaskList tasks={tasks} assignees={assignees} showAssignee={who === 'team'} newTask={{}} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Suspense
        fallback={
          <div className="flex flex-col gap-2 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
