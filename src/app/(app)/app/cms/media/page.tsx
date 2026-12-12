import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { MediaLibrary } from '@/modules/cms/media/components/media-library';
import { listFolders, listLibrary, PAGE_SIZE } from '@/modules/cms/media/queries';
import { notFound } from 'next/navigation';

export const metadata: Metadata = { title: 'Media library' };

type SP = Promise<{ folder?: string; q?: string; missing?: string; page?: string }>;

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  if (!can(session, 'media', 'view')) notFound();
  const sp = await searchParams;
  const folder = sp.folder === 'unfiled' || sp.folder === 'listings' || (sp.folder && /^[0-9a-f-]{36}$/i.test(sp.folder)) ? sp.folder : 'all';
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 60) : '';
  const missingAlt = sp.missing === '1';
  const page = Math.max(0, Number.parseInt(sp.page ?? '0', 10) || 0);
  const [lib, f] = await Promise.all([listLibrary(session, { folder, q, missingAlt, page }), listFolders(session)]);
  return (
    <MediaLibrary
      items={lib.items}
      total={lib.total}
      page={page}
      pageSize={PAGE_SIZE}
      folders={f.folders}
      counts={{ all: f.all, unfiled: f.unfiled, listings: f.listings }}
      folder={folder}
      q={q}
      missingAlt={missingAlt}
      canEdit={can(session, 'media', 'edit')}
      canDelete={can(session, 'media', 'delete')}
    />
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader title="Media library" description="Images and documents for the website, blog and area guides." />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
