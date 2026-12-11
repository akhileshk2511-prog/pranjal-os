import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { listRoles } from '@/modules/admin/roles';
import { CloneRoleButton } from './role-client';

export const metadata: Metadata = { title: 'Roles and permissions' };

async function RolesList() {
  const session = await requireSession();
  if (!can(session, 'roles', 'view')) {
    return <p className="px-4 text-ui text-fg-muted md:px-6">You do not have access to roles. Ask a director.</p>;
  }
  const roles = await listRoles();
  const canCreate = can(session, 'roles', 'create');
  return (
    <div className="px-4 pb-10 md:px-6">
      {canCreate ? (
        <div className="mb-4 flex justify-end">
          <CloneRoleButton roles={roles.map((r) => ({ id: r.id, name: r.name }))} />
        </div>
      ) : null}
      <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface" aria-label="Roles">
        {roles.map((r) => (
          <li key={r.id}>
            <Link
              href={`/app/settings/roles/${r.id}`}
              prefetch
              className="flex items-center gap-4 px-4 py-3 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-surface-raised"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-fg">{r.name}</span>
                  {r.isSystem ? <Badge>System</Badge> : <Badge variant="brand">Custom</Badge>}
                </div>
                {r.description ? <p className="truncate text-small text-fg-muted">{r.description}</p> : null}
              </div>
              <span className="text-small text-fg-muted tabular-nums">
                {r.userCount} {r.userCount === 1 ? 'user' : 'users'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function RolesPage() {
  return (
    <>
      <PageHeader
        title="Roles and permissions"
        description="Decide what each role can see and do. Changes apply on each person's next click."
      />
      <Suspense
        fallback={
          <div className="space-y-2 px-4 md:px-6">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        }
      >
        <RolesList />
      </Suspense>
    </>
  );
}
