import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { getRole } from '@/modules/admin/roles';
import { RoleEditor } from '../role-client';

export const metadata: Metadata = { title: 'Role' };

async function Editor({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(roleId)) notFound();
  const session = await requireSession();
  if (!can(session, 'roles', 'view')) notFound();
  const role = await getRole(roleId);
  if (!role) notFound();
  return (
    <RoleEditor
      role={role}
      canEdit={can(session, 'roles', 'edit') && (role.key !== 'super_admin' || session.isSuperAdmin)}
      canDelete={can(session, 'roles', 'delete') && !role.isSystem}
    />
  );
}

export default function RolePage({ params }: PageProps<'/app/settings/roles/[roleId]'>) {
  return (
    <div className="pb-6">
      <div className="px-4 pt-4 md:px-6">
        <Link href="/app/settings/roles" className="inline-flex items-center gap-1 text-small text-fg-muted hover:text-fg">
          <ChevronLeft className="size-4" aria-hidden /> All roles
        </Link>
      </div>
      <Suspense
        fallback={
          <div className="space-y-3 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-[480px] w-full" />
          </div>
        }
      >
        <Editor params={params} />
      </Suspense>
    </div>
  );
}
