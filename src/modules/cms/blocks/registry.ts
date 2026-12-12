// Block registry for the page builder (F12.1). Plain data and zod, safe on server and client.
// Each block type declares its editor fields, defaults and a zod schema; the public renderer
// (render.tsx) maps the same type keys to server components. Unknown props are dropped on save.
import { z } from 'zod';

export type FieldDef =
  | { key: string; label: string; kind: 'text' | 'textarea' | 'url' | 'markdown'; placeholder?: string; help?: string; max?: number }
  | { key: string; label: string; kind: 'select'; options: { value: string; label: string }[] }
  | { key: string; label: string; kind: 'boolean'; help?: string }
  | { key: string; label: string; kind: 'number'; min: number; max: number }
  | { key: string; label: string; kind: 'form' }
  | { key: string; label: string; kind: 'list'; itemLabel: string; max: number; fields: { key: string; label: string; kind: 'text' | 'textarea' }[] };

export interface BlockDef {
  type: BlockType;
  label: string;
  description: string;
  /** Does this block render client JS on the public page? Shown in the palette so editors know the cost. */
  interactive?: boolean;
  fields: FieldDef[];
  schema: z.ZodType<Record<string, unknown>>;
}

const t = (max = 200) => z.string().trim().max(max).default('');
// Links: site paths, https URLs, tel: and mailto:. Anything else (javascript:, data:) is dropped.
export const safeHref = z
  .string()
  .trim()
  .max(500)
  .default('')
  .transform((v) => (isSafeHref(v) ? v : ''));

export function isSafeHref(v: string): boolean {
  if (!v) return true;
  if (v.startsWith('/') && !v.startsWith('//')) return true;
  if (v.startsWith('#')) return true;
  return /^(https:\/\/|http:\/\/|tel:\+?[\d ]+$|mailto:[^\s]+$)/i.test(v);
}

const listOf = <S extends z.ZodRawShape>(shape: S, max: number) => z.array(z.object(shape)).max(max).default([]);

export const BLOCK_TYPES = ['hero', 'text', 'image', 'cta', 'faq', 'stats', 'listing_grid', 'area_cards', 'form', 'video', 'spacer'] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

const heroSchema = z.object({
  eyebrow: t(80),
  heading: t(140),
  subheading: t(400),
  ctaLabel: t(40),
  ctaHref: safeHref,
  secondaryLabel: t(40),
  secondaryHref: safeHref,
  imageUrl: safeHref,
  imageAlt: t(200),
  align: z.enum(['left', 'center']).default('left'),
  tone: z.enum(['light', 'brand']).default('light'),
});

export const BLOCKS: Record<BlockType, BlockDef> = {
  hero: {
    type: 'hero',
    label: 'Hero',
    description: 'Large heading with buttons and an optional image',
    fields: [
      { key: 'eyebrow', label: 'Small label above', kind: 'text' },
      { key: 'heading', label: 'Heading', kind: 'text', max: 140 },
      { key: 'subheading', label: 'Supporting line', kind: 'textarea', max: 400 },
      { key: 'ctaLabel', label: 'Main button text', kind: 'text' },
      { key: 'ctaHref', label: 'Main button link', kind: 'url', placeholder: '/rent or https://' },
      { key: 'secondaryLabel', label: 'Second button text', kind: 'text' },
      { key: 'secondaryHref', label: 'Second button link', kind: 'url' },
      { key: 'imageUrl', label: 'Image URL', kind: 'url', help: 'Use an image from the media library or a site path' },
      { key: 'imageAlt', label: 'Image description', kind: 'text', help: 'Describe the image for screen readers' },
      { key: 'align', label: 'Alignment', kind: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }] },
      { key: 'tone', label: 'Background', kind: 'select', options: [{ value: 'light', label: 'Light' }, { value: 'brand', label: 'Soft brand tint' }] },
    ],
    schema: heroSchema,
  },
  text: {
    type: 'text',
    label: 'Text',
    description: 'Heading and paragraphs. Supports ## headings, **bold**, lists and links',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'body', label: 'Body', kind: 'markdown', max: 8000, help: 'Blank line between paragraphs. "- " for a list. [text](/link) for a link.' },
      { key: 'width', label: 'Width', kind: 'select', options: [{ value: 'narrow', label: 'Reading width' }, { value: 'wide', label: 'Wide' }] },
    ],
    schema: z.object({ heading: t(160), body: t(8000), width: z.enum(['narrow', 'wide']).default('narrow') }),
  },
  image: {
    type: 'image',
    label: 'Image',
    description: 'One image with a caption',
    fields: [
      { key: 'src', label: 'Image URL', kind: 'url' },
      { key: 'alt', label: 'Image description', kind: 'text', help: 'Required for accessibility' },
      { key: 'caption', label: 'Caption', kind: 'text' },
      { key: 'aspect', label: 'Shape', kind: 'select', options: [{ value: '16/9', label: 'Wide 16:9' }, { value: '4/3', label: 'Classic 4:3' }, { value: '1/1', label: 'Square' }] },
    ],
    schema: z.object({ src: safeHref, alt: t(200), caption: t(200), aspect: z.enum(['16/9', '4/3', '1/1']).default('16/9') }),
  },
  cta: {
    type: 'cta',
    label: 'Call to action',
    description: 'A short band with one button, or a WhatsApp button',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'body', label: 'Supporting line', kind: 'textarea' },
      { key: 'buttonLabel', label: 'Button text', kind: 'text' },
      { key: 'buttonHref', label: 'Button link', kind: 'url' },
      { key: 'whatsapp', label: 'Use the WhatsApp number from site settings', kind: 'boolean' },
    ],
    schema: z.object({ heading: t(140), body: t(300), buttonLabel: t(40), buttonHref: safeHref, whatsapp: z.boolean().default(false) }),
  },
  faq: {
    type: 'faq',
    label: 'Questions and answers',
    description: 'Expandable questions. Adds FAQ structured data for search engines',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'items', label: 'Questions', kind: 'list', itemLabel: 'question', max: 20, fields: [{ key: 'q', label: 'Question', kind: 'text' }, { key: 'a', label: 'Answer', kind: 'textarea' }] },
    ],
    schema: z.object({ heading: t(140), items: listOf({ q: t(200), a: t(1500) }, 20) }),
  },
  stats: {
    type: 'stats',
    label: 'Numbers',
    description: 'Up to four figures. Only use numbers you can back up',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'items', label: 'Figures', kind: 'list', itemLabel: 'figure', max: 4, fields: [{ key: 'value', label: 'Figure', kind: 'text' }, { key: 'label', label: 'Label', kind: 'text' }] },
    ],
    schema: z.object({ heading: t(140), items: listOf({ value: t(20), label: t(80) }, 4) }),
  },
  listing_grid: {
    type: 'listing_grid',
    label: 'Listings',
    description: 'Live listings from the PMS. Updates when agents publish',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'source', label: 'Which listings', kind: 'select', options: [{ value: 'featured', label: 'Featured' }, { value: 'rent', label: 'Latest rentals' }, { value: 'projects', label: 'New projects' }] },
      { key: 'limit', label: 'How many', kind: 'number', min: 2, max: 12 },
      { key: 'viewAllHref', label: '"View all" link', kind: 'url' },
    ],
    schema: z.object({ heading: t(140), source: z.enum(['featured', 'rent', 'projects']).default('featured'), limit: z.coerce.number().int().min(2).max(12).default(6), viewAllHref: safeHref }),
  },
  area_cards: {
    type: 'area_cards',
    label: 'Area guides',
    description: 'Cards linking to area guides with live listing counts',
    fields: [
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'limit', label: 'How many', kind: 'number', min: 2, max: 16 },
    ],
    schema: z.object({ heading: t(140), limit: z.coerce.number().int().min(2).max(16).default(8) }),
  },
  form: {
    type: 'form',
    label: 'Form',
    description: 'A form from the forms builder. Every reply becomes a lead',
    interactive: true,
    fields: [
      { key: 'formKey', label: 'Form', kind: 'form' },
      { key: 'heading', label: 'Heading', kind: 'text' },
      { key: 'intro', label: 'Intro line', kind: 'textarea' },
    ],
    schema: z.object({ formKey: z.string().trim().max(60).regex(/^[a-z0-9_-]*$/).default(''), heading: t(140), intro: t(300) }),
  },
  video: {
    type: 'video',
    label: 'Video',
    description: 'A YouTube video, loaded only when someone presses play',
    fields: [
      { key: 'youtubeId', label: 'YouTube link or ID', kind: 'text' },
      { key: 'title', label: 'Video title', kind: 'text' },
    ],
    schema: z.object({ youtubeId: z.string().trim().max(200).default('').transform(youtubeIdFrom), title: t(140) }),
  },
  spacer: {
    type: 'spacer',
    label: 'Spacer',
    description: 'Breathing room between sections, with an optional line',
    fields: [
      { key: 'size', label: 'Size', kind: 'select', options: [{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }] },
      { key: 'divider', label: 'Show a line', kind: 'boolean' },
    ],
    schema: z.object({ size: z.enum(['sm', 'md', 'lg']).default('md'), divider: z.boolean().default(false) }),
  },
};

export function youtubeIdFrom(v: string): string {
  const s = v.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  return m ? m[1]! : '';
}

export interface Block {
  id: string;
  type: BlockType;
  props: Record<string, unknown>;
}

export const MAX_BLOCKS = 60;

const rawBlock = z.object({ id: z.string().min(1).max(40), type: z.enum(BLOCK_TYPES), props: z.record(z.string(), z.unknown()).default({}) });

/** Parses a block tree: unknown types fail, props are normalised with defaults, unknown props dropped. */
export const blockTreeSchema = z
  .array(rawBlock)
  .max(MAX_BLOCKS, `A page can hold up to ${MAX_BLOCKS} blocks`)
  .transform((arr, ctx) => {
    const out: Block[] = [];
    const seen = new Set<string>();
    arr.forEach((b, i) => {
      const r = BLOCKS[b.type].schema.safeParse(b.props);
      if (!r.success) {
        ctx.addIssue({ code: 'custom', path: [i, 'props'], message: `${BLOCKS[b.type].label}: ${r.error.issues[0]?.message ?? 'invalid'}` });
        return;
      }
      const id = seen.has(b.id) ? `${b.id}-${i}` : b.id;
      seen.add(id);
      out.push({ id, type: b.type, props: r.data });
    });
    return out;
  });

export function defaultProps(type: BlockType): Record<string, unknown> {
  return BLOCKS[type].schema.parse({});
}

export function newBlockId(): string {
  return `b${Math.random().toString(36).slice(2, 10)}`;
}

/** One-line summary for the outline list in the builder. */
export function blockSummary(b: Block): string {
  const p = b.props as Record<string, unknown>;
  const s = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
  switch (b.type) {
    case 'hero':
    case 'text':
    case 'cta':
    case 'faq':
    case 'stats':
    case 'listing_grid':
    case 'area_cards':
      return s('heading') || BLOCKS[b.type].description;
    case 'form':
      return s('formKey') ? `Form: ${s('formKey')}` : 'No form picked yet';
    case 'image':
      return s('alt') || s('src') || 'No image yet';
    case 'video':
      return s('title') || s('youtubeId') || 'No video yet';
    case 'spacer':
      return `${s('size')} space${p.divider ? ' with a line' : ''}`;
  }
}

/** Checks an editor should see before publishing (not blocking save). */
export function publishWarnings(blocks: Block[]): string[] {
  const w: string[] = [];
  if (!blocks.length) w.push('The page has no blocks yet');
  if (!blocks.some((b) => b.type === 'hero' || (b.type === 'text' && (b.props.heading as string)))) w.push('Add a hero or a text block with a heading, so the page has a main heading');
  blocks.forEach((b) => {
    if (b.type === 'image' && b.props.src && !b.props.alt) w.push('An image has no description');
    if (b.type === 'hero' && b.props.imageUrl && !b.props.imageAlt) w.push('The hero image has no description');
    if (b.type === 'form' && !b.props.formKey) w.push('A form block has no form picked');
  });
  return w;
}
