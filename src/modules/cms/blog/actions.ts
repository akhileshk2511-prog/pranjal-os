'use server';
// Blog and guide writes. Saving needs cms edit (create for new posts); going live needs cms approve.
// Copy is run through the fair-housing filter before it can go live, same as listing copy.
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { categories, posts } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { tags } from '@/lib/cache/tags';
import { fairHousingError } from '@/lib/fair-housing';
import { slugify } from '@/lib/slug';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { searchListingOptions } from './queries';
import { docToText, readingMinutes, sanitizeDoc, type DocNode } from './doc';
import { categoryInput, postInput, publishInput } from './schema';

const postTags = (slug: string, old?: string | null) => [tags.posts(), tags.post(slug), tags.sitemap('posts'), ...(old && old !== slug ? [tags.post(old)] : [])];

export const savePost = action(
  {
    module: 'cms',
    perm: 'edit',
    input: postInput,
    audit: { action: 'update', entityType: 'posts' },
    tags: (_i, d: { id: string; slug: string; oldSlug: string | null; created: boolean }) => postTags(d.slug, d.oldSlug),
  },
  async ({ tx, session, input, setAudit }) => {
    const body = sanitizeDoc(input.body as DocNode);
    const bodyText = docToText(body);
    const values = {
      kind: input.kind,
      title: input.title,
      slug: input.slug,
      excerpt: input.excerpt || null,
      body: body as unknown as Record<string, unknown>,
      bodyText,
      readingMinutes: readingMinutes(bodyText),
      categoryId: input.categoryId ?? null,
      authorUserId: input.authorUserId ?? null,
      coverMediaId: input.coverMediaId ?? null,
      relatedListingIds: input.relatedListingIds,
      relatedMicroMarketIds: input.relatedMicroMarketIds,
      faqs: input.faqs,
      seo: input.seo,
      updatedBy: session.userId,
    };
    const clash = await tx
      .select({ id: posts.id })
      .from(posts)
      .where(and(eq(posts.kind, input.kind), eq(posts.slug, input.slug), eq(posts.locale, 'en'), isNull(posts.deletedAt), ...(input.id ? [ne(posts.id, input.id)] : [])))
      .limit(1);
    if (clash.length) throw new ActionError('Another post already uses this slug');

    if (!input.id) {
      const [row] = await tx
        .insert(posts)
        .values({ ...values, organisationId: session.orgId, authorUserId: input.authorUserId ?? session.userId, createdBy: session.userId })
        .returning({ id: posts.id, slug: posts.slug });
      setAudit({ entityId: row!.id, summary: `Created ${input.kind} "${input.title}"` });
      return { id: row!.id, slug: row!.slug, oldSlug: null, created: true };
    }
    const [prev] = await tx.select({ slug: posts.slug, status: posts.status }).from(posts).where(and(eq(posts.id, input.id), isNull(posts.deletedAt)));
    if (!prev) throw new ActionError('Post not found');
    if (prev.status === 'published' || prev.status === 'scheduled') {
      const fh = fairHousingError(`${input.title}\n${input.excerpt ?? ''}\n${bodyText}`);
      if (fh) throw new ActionError(fh);
    }
    await tx.update(posts).set(values).where(eq(posts.id, input.id));
    setAudit({ entityId: input.id, summary: `Saved ${input.kind} "${input.title}"` });
    return { id: input.id, slug: input.slug, oldSlug: prev.slug, created: false };
  },
);

export const publishPost = action(
  {
    module: 'cms',
    perm: 'approve',
    input: publishInput,
    audit: { action: 'update', entityType: 'posts' },
    tags: (_i, d: { id: string; slug: string; status: 'draft' | 'scheduled' | 'published' | 'archived' }) => postTags(d.slug),
  },
  async ({ tx, session, input, setAudit }) => {
    const [p] = await tx.select().from(posts).where(and(eq(posts.id, input.id), isNull(posts.deletedAt)));
    if (!p) throw new ActionError('Post not found');
    const now = new Date();
    if (input.mode === 'now' || input.mode === 'schedule') {
      const fh = fairHousingError(`${p.title}\n${p.excerpt ?? ''}\n${p.bodyText ?? ''}`);
      if (fh) throw new ActionError(fh);
      if (!p.bodyText || p.bodyText.trim().length < 40) throw new ActionError('Write the post before publishing it');
    }
    let patch: Partial<typeof posts.$inferInsert>;
    let summary: string;
    if (input.mode === 'now') {
      patch = { status: 'published', publishedAt: p.publishedAt ?? now, scheduledAt: null };
      summary = `Published "${p.title}"`;
    } else if (input.mode === 'schedule') {
      const at = input.at ? new Date(input.at) : null;
      if (!at || at.getTime() <= now.getTime() + 30_000) throw new ActionError('Pick a time in the future');
      patch = { status: 'scheduled', scheduledAt: at, publishedAt: null };
      summary = `Scheduled "${p.title}" for ${at.toISOString()}`;
    } else if (input.mode === 'unpublish') {
      patch = { status: 'draft', scheduledAt: null };
      summary = `Moved "${p.title}" back to draft`;
    } else {
      patch = { status: 'archived', scheduledAt: null };
      summary = `Archived "${p.title}"`;
    }
    await tx.update(posts).set({ ...patch, updatedBy: session.userId }).where(eq(posts.id, p.id));
    setAudit({ entityId: p.id, summary, changes: { status: { from: p.status, to: patch.status } } });
    return { id: p.id, slug: p.slug, status: patch.status! };
  },
);

export const deletePost = action(
  { module: 'cms', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'posts' }, tags: (_i, d: { id: string; slug: string }) => postTags(d.slug) },
  async ({ tx, session, input }) => {
    const [p] = await tx
      .update(posts)
      .set({ deletedAt: new Date(), updatedBy: session.userId })
      .where(and(eq(posts.id, input.id), isNull(posts.deletedAt)))
      .returning({ id: posts.id, slug: posts.slug });
    if (!p) throw new ActionError('Post not found');
    return p;
  },
);

export const createCategory = action(
  { module: 'cms', perm: 'edit', input: categoryInput, audit: { action: 'create', entityType: 'categories' }, tags: [tags.posts()] },
  async ({ tx, session, input }) => {
    const slug = slugify(input.name);
    if (!slug) throw new ActionError('Use letters or numbers in the name');
    const [have] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(and(eq(categories.kind, input.kind), eq(categories.slug, slug), isNull(categories.deletedAt)));
    if (have) return { id: have.id, label: have.name, kind: input.kind };
    const [row] = await tx
      .insert(categories)
      .values({ organisationId: session.orgId, kind: input.kind, name: input.name, slug, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: categories.id });
    return { id: row!.id, label: input.name, kind: input.kind };
  },
);

/** Related-listings picker search. Read only. */
export async function findListingsForPost(q: string): Promise<{ id: string; code: string; title: string }[]> {
  const session = await requireSession();
  if (!can(session, 'cms', 'edit')) return [];
  const term = q.trim().slice(0, 40);
  if (term.length < 2) return [];
  return searchListingOptions(session, term);
}
