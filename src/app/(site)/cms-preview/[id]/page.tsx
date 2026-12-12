// Live preview of a page draft for the builder (staff only, never indexed). Rendered on each request.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { BlockRenderer } from '@/modules/cms/blocks/render';
import { blockTreeSchema } from '@/modules/cms/blocks/registry';
import { getDraftPage } from '@/modules/cms/pages/public';
import { getSiteOrg } from '@/modules/site/org';
import { PreviewBridge } from './preview-bridge';

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false } };

async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect(`/login?next=/cms-preview/${id}`);
  if (!can(session, 'cms', 'view')) notFound();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const page = await getDraftPage(session.orgId, id);
  if (!page) notFound();
  const parsed = blockTreeSchema.safeParse(page.blocks);
  const org = await getSiteOrg();
  return (
    <div data-testid="cms-preview">
      <BlockRenderer blocks={parsed.success ? parsed.data : []} ctx={{ org, pagePath: page.path, preview: true }} />
      {page.blocks.length === 0 ? <p className="mx-auto max-w-3xl px-4 py-20 text-center text-slate">Add a block from the left to start.</p> : null}
      <PreviewBridge />
    </div>
  );
}

export default function PreviewPage({ params }: PageProps<'/cms-preview/[id]'>) {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <Preview params={params} />
    </Suspense>
  );
}
