import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { can } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import { StatusBadge } from '@/modules/cms/blog/components/status-badge';
import { listPosts, postCounts, postHref, type PostKind, type PostStatus } from '@/modules/cms/blog/queries';

export const metadata: Metadata = { title: 'Blog and guides' };

type SP = Promise<{ kind?: string; status?: string; q?: string }>;
const KINDS: { key: PostKind | 'all'; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'blog', label: 'Blog' }, { key: 'guide', label: 'Guides' }];
const STATUSES: { key: PostStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Any status' }, { key: 'draft', label: 'Drafts' }, { key: 'scheduled', label: 'Scheduled' }, { key: 'published', label: 'Published' }, { key: 'archived', label: 'Archived' },
];
const tab = (on: boolean) => cn('rounded-xs px-3 py-1 whitespace-nowrap', on ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg');

async function Body({ searchParams }: { searchParams: SP }) {
  const session = await requireSession();
  const sp = await searchParams;
  const kind = KINDS.find((k) => k.key === sp.kind)?.key ?? 'all';
  const status = STATUSES.find((s) => s.key === sp.status)?.key ?? 'all';
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 80) : '';
  const [rows, counts] = await Promise.all([listPosts(session, { kind, status, q }), postCounts(session)]);
  const href = (p: Record<string, string>) => `/app/cms/posts?${new URLSearchParams({ ...(kind !== 'all' ? { kind } : {}), ...(status !== 'all' ? { status } : {}), ...(q ? { q } : {}), ...p })}`;
  return (
    <>
      <p className="mb-3 text-ui text-fg-muted">{counts.published} published, {counts.scheduled} scheduled, {counts.draft} drafts</p>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Type">
            {KINDS.map((k) => <Link key={k.key} href={href({ kind: k.key })} aria-current={k.key === kind ? 'page' : undefined} className={tab(k.key === kind)}>{k.label}</Link>)}
          </nav>
          <nav className="flex max-w-full overflow-x-auto rounded-sm border border-border p-0.5 text-ui" aria-label="Status">
            {STATUSES.map((s) => <Link key={s.key} href={href({ status: s.key })} aria-current={s.key === status ? 'page' : undefined} className={tab(s.key === status)}>{s.label}</Link>)}
          </nav>
        </div>
        <form action="/app/cms/posts" className="flex gap-2">
          {kind !== 'all' ? <input type="hidden" name="kind" value={kind} /> : null}
          <input name="q" defaultValue={q} placeholder="Search title or address" aria-label="Search posts" className="h-9 w-64 rounded-sm border border-border bg-surface px-3 text-ui" />
        </form>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">{q ? `No posts match "${q}".` : 'No posts here yet.'}</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-ui" data-testid="posts-table">
            <thead className="bg-neutral-50 text-left text-caption text-fg-muted">
              <tr><th className="px-3 py-2">Title</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Date</th><th className="px-3 py-2"><span className="sr-only">View</span></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border hover:bg-neutral-50">
                  <td className="max-w-md px-3 py-2">
                    <Link href={`/app/cms/posts/${r.id}`} className="font-medium text-fg hover:underline">{r.title}</Link>
                    <span className="block truncate text-caption text-fg-muted">{postHref(r.kind, r.slug)}{r.authorName ? `, by ${r.authorName}` : ''}</span>
                  </td>
                  <td className="px-3 py-2">{r.kind === 'guide' ? 'Guide' : 'Blog'}</td>
                  <td className="px-3 py-2">{r.categoryName ?? <span className="text-fg-muted">None</span>}</td>
                  <td className="px-3 py-2"><StatusBadge status={r.status} scheduledAt={r.scheduledAt} /></td>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(r.publishedAt ?? r.scheduledAt ?? r.updatedAt)}</td>
                  <td className="px-3 py-2">{r.status === 'published' ? <a href={postHref(r.kind, r.slug)} target="_blank" rel="noreferrer" className="text-primary underline">View</a> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

async function NewButtons() {
  const session = await requireSession();
  if (!can(session, 'cms', 'edit')) return null;
  return (
    <>
      <Link href="/app/cms/posts/new?kind=guide" className="rounded-sm border border-border px-3 py-1.5 text-ui hover:bg-neutral-50">New guide</Link>
      <Link href="/app/cms/posts/new?kind=blog" className="rounded-sm bg-primary px-3 py-1.5 text-ui font-medium text-primary-fg hover:bg-primary-hover" data-testid="new-post">New post</Link>
    </>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title="Blog and guides" description="Write, schedule and publish posts and guides for the website." actions={<Suspense fallback={null}><NewButtons /></Suspense>} />
      <div className="px-4 pb-8 md:px-6">
        <Suspense fallback={<div className="flex flex-col gap-2"><Skeleton className="h-9 w-96" /><Skeleton className="h-64 w-full" /></div>}>
          <Body searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
