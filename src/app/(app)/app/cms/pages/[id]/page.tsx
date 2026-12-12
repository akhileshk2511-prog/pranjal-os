import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { withOrg } from '@/db/client';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { NoAccess } from '@/modules/admin/components/settings-ui';
import { listForms } from '@/modules/cms/forms/queries';
import { Builder } from '@/modules/cms/pages/components/builder';
import { getPageForEdit } from '@/modules/cms/pages/queries';

export const metadata: Metadata = { title: 'Page builder' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!can(session, 'cms', 'view')) return <NoAccess what="Website pages" />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [page, forms] = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => [await getPageForEdit(tx, id), await listForms(tx)] as const);
  if (!page) notFound();
  return <Builder key={page.id} page={page} forms={forms.filter((f) => f.isActive).map((f) => ({ key: f.key, name: f.name }))} canPublish={can(session, 'cms', 'edit')} />;
}

export default function Page({ params }: PageProps<'/app/cms/pages/[id]'>) {
  return (
    <Suspense
      fallback={
        <div className="grid h-[calc(100dvh-3.5rem)] grid-cols-[260px_1fr_320px] gap-3 p-3">
          <Skeleton className="h-full" />
          <Skeleton className="h-full" />
          <Skeleton className="h-full" />
        </div>
      }
    >
      <Body params={params} />
    </Suspense>
  );
}
