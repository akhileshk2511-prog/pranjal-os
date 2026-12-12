// Validation for blog posts and guides. Pure, shared by the editor and the server actions.
import { z } from 'zod';

const docNode: z.ZodType<{ type: string; [k: string]: unknown }> = z.lazy(() =>
  z.object({
    type: z.string().max(40),
    attrs: z.record(z.string(), z.unknown()).optional(),
    content: z.array(docNode).max(5000).optional(),
    marks: z.array(z.object({ type: z.string().max(40), attrs: z.record(z.string(), z.unknown()).optional() })).max(10).optional(),
    text: z.string().max(20000).optional(),
  }).loose(),
);

export const slugSchema = z.string().trim().min(2, 'Add a slug').max(90).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower case letters, numbers and single hyphens');

export const faqSchema = z.object({ q: z.string().trim().min(3).max(300), a: z.string().trim().min(3).max(2000) });

export const seoSchema = z.object({
  title: z.string().trim().max(70, 'Keep the SEO title under 70 characters').optional(),
  description: z.string().trim().max(170, 'Keep the meta description under 170 characters').optional(),
  noindex: z.boolean().optional(),
  canonical: z.string().trim().max(300).optional(),
});

export const postInput = z.object({
  id: z.uuid().optional(),
  kind: z.enum(['blog', 'guide']),
  title: z.string().trim().min(4, 'Add a title').max(140),
  slug: slugSchema,
  excerpt: z.string().trim().max(320).optional().default(''),
  body: docNode,
  categoryId: z.uuid().nullable().optional(),
  authorUserId: z.uuid().nullable().optional(),
  coverMediaId: z.uuid().nullable().optional(),
  relatedListingIds: z.array(z.uuid()).max(6).default([]),
  relatedMicroMarketIds: z.array(z.uuid()).max(6).default([]),
  faqs: z.array(faqSchema).max(12).default([]),
  seo: seoSchema.default({}),
});
export type PostInput = z.input<typeof postInput>;

export const publishInput = z.object({
  id: z.uuid(),
  mode: z.enum(['now', 'schedule', 'unpublish', 'archive']),
  /** ISO time, required for schedule; must be in the future. */
  at: z.string().datetime({ offset: true }).optional(),
});

export const categoryInput = z.object({
  kind: z.enum(['blog', 'guide']),
  name: z.string().trim().min(2).max(60),
});

export const SEO_LIMITS = { title: 60, description: 155 } as const;

/** Quick checks shown next to the SEO fields. Advice only, never blocks saving. */
export function seoHints(p: { title: string; excerpt?: string; seo?: { title?: string; description?: string }; bodyWords: number }): string[] {
  const out: string[] = [];
  const t = p.seo?.title || p.title;
  const d = p.seo?.description || p.excerpt || '';
  if (t.length > SEO_LIMITS.title) out.push(`Search title is ${t.length} characters; Google shows about ${SEO_LIMITS.title}.`);
  if (!d) out.push('Add an excerpt or meta description so search results show a summary.');
  else if (d.length > SEO_LIMITS.description) out.push(`Meta description is ${d.length} characters; about ${SEO_LIMITS.description} show in results.`);
  if (p.bodyWords < 300) out.push(`The post has ${p.bodyWords} words. Guides that rank usually have 600 or more.`);
  return out;
}
