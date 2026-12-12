// Area guide and building content validation. Pure. Sections match what the public area page renders:
// heading, paragraphs, optional bullets, and a "being verified" flag for facts awaiting a check.
import { z } from 'zod';

export interface AreaSection {
  key: string;
  heading: string;
  paragraphs: string[];
  bullets: string[];
  toVerify: boolean;
}

export const SECTION_PRESETS: { key: string; heading: string }[] = [
  { key: 'overview', heading: 'Overview' },
  { key: 'connectivity', heading: 'Getting around' },
  { key: 'schools', heading: 'Schools and hospitals' },
  { key: 'lifestyle', heading: 'Shopping, food and parks' },
  { key: 'good-and-could-be-better', heading: 'Good, and could be better' },
];

export const sectionSchema = z.object({
  key: z.string().trim().min(1).max(40).regex(/^[a-z0-9-]+$/, 'Section keys use lower case letters, numbers and hyphens'),
  heading: z.string().trim().min(2, 'Each section needs a heading').max(80),
  paragraphs: z.array(z.string().trim().min(1).max(2000)).max(12),
  bullets: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  toVerify: z.boolean().default(false),
});

export const areaInput = z.object({
  microMarketId: z.uuid(),
  title: z.string().trim().min(4).max(120),
  intro: z.string().trim().max(600).default(''),
  sections: z.array(sectionSchema).max(12).refine((s) => new Set(s.map((x) => x.key)).size === s.length, 'Two sections share a key'),
  faqs: z.array(z.object({ q: z.string().trim().min(3).max(300), a: z.string().trim().min(3).max(2000) })).max(15).default([]),
  heroMediaId: z.uuid().nullable().optional(),
  seo: z.object({ title: z.string().trim().max(70).optional(), description: z.string().trim().max(170).optional() }).default({}),
  /** Mark the facts as checked today (updates the "last reviewed" stamp on the public page). */
  reviewed: z.boolean().default(false),
  publish: z.enum(['keep', 'publish', 'unpublish']).default('keep'),
});
export type AreaInput = z.input<typeof areaInput>;

export const buildingContentInput = z.object({
  id: z.uuid(),
  description: z.string().trim().max(1500).default(''),
  seo: z.object({ title: z.string().trim().max(70).optional(), description: z.string().trim().max(170).optional() }).default({}),
});

/** Splits a textarea into paragraphs (blank line separated) and trims. */
export function splitParagraphs(s: string): string[] {
  return s.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/** One bullet per non-empty line, leading "-" or "*" removed. */
export function splitBullets(s: string): string[] {
  return s.split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
}
