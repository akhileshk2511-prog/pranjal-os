import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { PostEditor } from '@/modules/cms/blog/components/post-editor';
import { editorOptions, getPostForEdit } from '@/modules/cms/blog/queries';
import { siteUrl } from '@/modules/site/urls';

export const metadata: Metadata = { title: 'Edit post' };

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !can(session, 'cms', 'view')) notFound();
  const [post, options] = await Promise.all([getPostForEdit(session, id), editorOptions(session)]);
  if (!post) notFound();
  return <PostEditor key={post.updatedAt} post={post} kind={post.kind} options={options} canPublish={can(session, 'cms', 'approve')} siteUrl={siteUrl('/').replace(/\/$/, '')} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="mx-auto w-full max-w-7xl">
      <PageHeader title="Edit post" actions={<Link href="/app/cms/posts" className="rounded-sm border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">All posts</Link>} />
      <div className="px-4 pb-10 md:px-6">
        <Suspense fallback={<Skeleton className="h-[600px] w-full" />}>
          <Editor params={params} />
        </Suspense>
      </div>
    </div>
  );
}
