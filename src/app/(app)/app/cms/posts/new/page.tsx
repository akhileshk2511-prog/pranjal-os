import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { PostEditor } from '@/modules/cms/blog/components/post-editor';
import { editorOptions } from '@/modules/cms/blog/queries';
import { siteUrl } from '@/modules/site/urls';
import { notFound } from 'next/navigation';

export const metadata: Metadata = { title: 'New post' };

async function Editor({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const session = await requireSession();
  if (!can(session, 'cms', 'edit')) notFound();
  const sp = await searchParams;
  const options = await editorOptions(session);
  return <PostEditor post={null} kind={sp.kind === 'guide' ? 'guide' : 'blog'} options={options} canPublish={can(session, 'cms', 'approve')} siteUrl={siteUrl('/').replace(/\/$/, '')} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader title="New post" />
      <div className="px-4 pb-10 md:px-6">
        <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
          <Editor searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
