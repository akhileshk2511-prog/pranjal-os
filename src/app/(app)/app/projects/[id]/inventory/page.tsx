import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { assertCan, can, scopeFor } from '@/lib/rbac';
import { InventoryBoard } from '@/modules/inventory/components/inventory-board';
import { holdLimitMin } from '@/modules/inventory/service';
import { getInventory } from '@/modules/projects/queries';

export const metadata: Metadata = { title: 'Inventory' };

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  assertCan(session, 'units', 'view');
  const data = await getInventory(session, id);
  if (!data) notFound();
  const p = data.project;
  return (
    <>
      <PageHeader
        title={p.name}
        description={`${p.microMarketName}${p.developerName ? `, ${p.developerName}` : ''}. MahaRERA ${p.reraNumbers.join(', ') || 'not added yet'}${p.possessionDate ? `. Possession ${formatDate(p.possessionDate)}` : ''}`}
      />
      <div className="px-4 pb-8 md:px-6">
        <InventoryBoard
          data={data}
          orgId={session.orgId}
          me={{ id: session.userId, name: session.fullName }}
          canHold={can(session, 'deals', 'create')}
          canManage={can(session, 'units', 'edit')}
          holdMaxMin={holdLimitMin(scopeFor(session, 'deals', 'create'))}
        />
      </div>
    </>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Link href="/app/projects" className="mx-4 mt-4 inline-block text-ui text-fg-muted hover:text-fg md:mx-6">All projects</Link>
      <Suspense
        fallback={
          <div className="flex flex-col gap-3 px-4 pt-6 md:px-6">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-[28rem] w-full" />
          </div>
        }
      >
        <Body params={params} />
      </Suspense>
    </div>
  );
}
