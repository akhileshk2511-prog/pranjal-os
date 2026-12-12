// Page model rules (F12.1 to F12.3): paths, SEO and editor inputs. Pure, shared by client and server.
import { z } from 'zod';
import { blockTreeSchema } from '../blocks/registry';

/** First path segments owned by coded routes. Builder pages cannot take them. */
export const RESERVED_SEGMENTS = new Set([
  'about', 'areas', 'blog', 'buildings', 'buy', 'calculators', 'careers', 'commercial', 'contact', 'guides', 'legal', 'new-projects',
  'projects', 'property', 'rent', 'reviews', 'sell-or-rent-your-property', 'team',
  'app', 'api', 'auth', 'login', 'kiosk', 'embed', 's', 'u', 'v', 'cms-preview', '_next', 'brand', 'seed',
  'sitemap.xml', 'robots.txt', 'llms.txt', 'favicon.ico',
]);

/** Normalises user input like "Diwali Offers/" into "/diwali-offers". */
export function normalisePath(input: string): string {
  const parts = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/[^/]+/, '')
    .split('/')
    .map((p) => p.replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, ''))
    .filter(Boolean);
  return `/${parts.join('/')}`;
}

export function pathProblem(path: string): string | null {
  if (path === '/') return 'The home page is built in code. Pick another path';
  if (!/^(\/[a-z0-9]+(?:-[a-z0-9]+)*){1,4}$/.test(path)) return 'Use up to 4 parts of lowercase letters, numbers and dashes, like /offers/diwali';
  if (path.length > 120) return 'The path is too long';
  const first = path.split('/')[1]!;
  if (RESERVED_SEGMENTS.has(first)) return `/${first} is used by another part of the website`;
  return null;
}

export const pathSchema = z
  .string()
  .max(200)
  .transform(normalisePath)
  .superRefine((p, ctx) => {
    const problem = pathProblem(p);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

export const seoSchema = z
  .object({
    title: z.string().trim().max(70, 'Keep the title under 70 characters').optional(),
    description: z.string().trim().max(170, 'Keep the description under 170 characters').optional(),
    noindex: z.boolean().optional(),
  })
  .default({});
export type PageSeo = z.output<typeof seoSchema>;

export const PAGE_TEMPLATES = ['blank', 'landing', 'campaign'] as const;

export const createPageInput = z.object({
  title: z.string().trim().min(2, 'Add a title').max(140),
  path: pathSchema,
  template: z.enum(PAGE_TEMPLATES).default('landing'),
});

export const saveDraftInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(2).max(140),
  path: pathSchema,
  blocks: blockTreeSchema,
  seo: seoSchema,
});

export const idInput = z.object({ id: z.uuid() });
export const publishInput = z.object({ id: z.uuid(), note: z.string().trim().max(200).optional() });
export const scheduleInput = z.object({ id: z.uuid(), at: z.coerce.date() });
export const rollbackInput = z.object({ id: z.uuid(), versionId: z.uuid() });
