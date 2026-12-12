// M12 lane D, pure parts: TipTap doc sanitising and text, the server renderer, SEO hints and Article JSON-LD,
// area section helpers, the mock caption adapter and upload sniffing.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { anchorId, docFromText, docToText, headingsOf, isLive, readingMinutes, safeHref, sanitizeDoc, type DocNode } from '@/modules/cms/blog/doc';
import { DocRenderer } from '@/modules/cms/blog/render';
import { postInput, seoHints } from '@/modules/cms/blog/schema';
import { articleJsonLd, absolute } from '@/modules/cms/blog/seo';
import { areaInput, splitBullets, splitParagraphs } from '@/modules/cms/areas/schema';
import { captionAdapter, mockCaption } from '@/integrations/ai-captions';

vi.mock('server-only', () => ({}));

const doc = (content: DocNode[]): DocNode => ({ type: 'doc', content });
const p = (text: string, marks?: DocNode['marks']): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] });

describe('safeHref', () => {
  it('allows web, mail, phone, site and anchor links', () => {
    for (const h of ['https://example.com', 'http://x.in/a', 'mailto:a@example.com', 'tel:+919000000001', '/rent', '#faqs']) expect(safeHref(h)).toBe(h);
  });
  it('blocks script, data and protocol-relative links', () => {
    for (const h of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '//evil.example', 'vbscript:x', '']) expect(safeHref(h)).toBeNull();
  });
});

describe('sanitizeDoc', () => {
  it('drops unknown nodes, unsafe links and unsafe images, and clamps heading levels', () => {
    const dirty = doc([
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Top' }] },
      { type: 'heading', attrs: { level: 6 }, content: [{ type: 'text', text: 'Deep' }] },
      { type: 'script', content: [{ type: 'text', text: 'x' }] },
      p('click', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }, { type: 'bold' }, { type: 'textStyle', attrs: { color: 'red' } }]),
      { type: 'image', attrs: { src: 'javascript:alert(1)', alt: 'x' } },
      { type: 'image', attrs: { src: '/media/a.webp', alt: 'A flat' } },
    ]);
    const clean = sanitizeDoc(dirty);
    expect(clean.content!.map((n) => n.type)).toEqual(['heading', 'heading', 'paragraph', 'image']);
    expect(clean.content![0]!.attrs).toEqual({ level: 2 });
    expect(clean.content![1]!.attrs).toEqual({ level: 4 });
    expect(clean.content![2]!.content![0]!.marks).toEqual([{ type: 'bold' }]);
    expect(clean.content![3]!.attrs).toEqual({ src: '/media/a.webp', alt: 'A flat' });
  });
  it('returns an empty doc for garbage', () => {
    expect(sanitizeDoc({ type: 'nope' }).type).toBe('doc');
  });
});

describe('doc text helpers', () => {
  const d = docFromText('Intro line.\n\n## First part\nSome words here.\n\n- one\n- two\n\n## First part\nAgain.');
  it('builds headings, paragraphs and bullet lists from plain text', () => {
    expect(d.content!.map((n) => n.type)).toEqual(['paragraph', 'heading', 'paragraph', 'bulletList', 'heading', 'paragraph']);
    expect(d.content![3]!.content).toHaveLength(2);
  });
  it('extracts text and unique anchors', () => {
    expect(docToText(d)).toContain('Some words here.');
    expect(docToText(d)).toContain('one');
    expect(headingsOf(d)).toEqual([{ id: 'first-part', text: 'First part' }, { id: 'first-part-2', text: 'First part' }]);
    expect(anchorId('', new Map())).toBe('section');
  });
  it('estimates reading time at 200 words a minute, at least 1', () => {
    expect(readingMinutes('word')).toBe(1);
    expect(readingMinutes(Array(1000).fill('w').join(' '))).toBe(5);
  });
  it('treats a passed schedule as live', () => {
    const now = new Date('2026-12-12T10:00:00Z');
    expect(isLive({ status: 'published', scheduledAt: null }, now)).toBe(true);
    expect(isLive({ status: 'scheduled', scheduledAt: '2026-12-12T09:59:00Z' }, now)).toBe(true);
    expect(isLive({ status: 'scheduled', scheduledAt: '2026-12-12T10:01:00Z' }, now)).toBe(false);
    expect(isLive({ status: 'draft', scheduledAt: null }, now)).toBe(false);
  });
});

describe('DocRenderer', () => {
  it('renders plain HTML with heading anchors, safe links only, and no scripts', () => {
    const html = renderToStaticMarkup(
      DocRenderer({
        doc: doc([
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Check the owner' }] },
          p('read more', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
          p('bad', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]),
          { type: 'bulletList', content: [{ type: 'listItem', content: [p('item')] }] },
        ]),
      }),
    );
    expect(html).toContain('<h2 id="check-the-owner"');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener nofollow"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('<li');
    expect(html).not.toContain('<script');
  });
});

describe('post validation and SEO', () => {
  it('rejects bad slugs and accepts a minimal post', () => {
    const base = { kind: 'blog', title: 'A good title', slug: 'a-good-title', body: { type: 'doc' } };
    expect(postInput.safeParse(base).success).toBe(true);
    expect(postInput.safeParse({ ...base, slug: 'Bad Slug' }).success).toBe(false);
    expect(postInput.safeParse({ ...base, slug: 'double--hyphen' }).success).toBe(false);
  });
  it('gives SEO hints for long titles, missing descriptions and thin posts', () => {
    const h = seoHints({ title: 'x'.repeat(80), excerpt: '', bodyWords: 120 });
    expect(h.join(' ')).toMatch(/Search title is 80/);
    expect(h.join(' ')).toMatch(/Add an excerpt/);
    expect(h.join(' ')).toMatch(/120 words/);
    expect(seoHints({ title: 'Short title', excerpt: 'A fine summary.', bodyWords: 900 })).toEqual([]);
  });
  it('builds Article JSON-LD with author Person and publisher', () => {
    const ld = articleJsonLd({
      title: 'T', description: 'D', url: 'https://site/blog/t', publishedAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-05T00:00:00.000Z',
      authorName: 'Chitra', imageUrl: 'https://site/a.webp', publisherName: 'Pranjal Properties', publisherLogo: null, wordCount: 500, section: 'Renting',
    });
    expect(ld['@type']).toBe('Article');
    expect(ld.author).toEqual({ '@type': 'Person', name: 'Chitra' });
    expect(ld.dateModified).toBe('2026-12-05T00:00:00.000Z');
    expect(ld.articleSection).toBe('Renting');
    expect(absolute('/x.webp', (p) => `https://site${p}`)).toBe('https://site/x.webp');
    expect(absolute('https://cdn/x', (p) => p)).toBe('https://cdn/x');
  });
});

describe('area content', () => {
  it('splits paragraphs and bullets', () => {
    expect(splitParagraphs('One\nline.\n\n  Two.  \n\n')).toEqual(['One line.', 'Two.']);
    expect(splitBullets('- a\n* b\n\n• c\nd')).toEqual(['a', 'b', 'c', 'd']);
  });
  it('refuses duplicate section keys', () => {
    const s = { key: 'overview', heading: 'Overview', paragraphs: ['x'], bullets: [], toVerify: false };
    const r = areaInput.safeParse({ microMarketId: '01900000-0000-7000-8000-000000000000', title: 'Area guide', sections: [s, s] });
    expect(r.success).toBe(false);
  });
});

describe('mock captions', () => {
  it('is deterministic and reads the file name and shape', async () => {
    const a = mockCaption({ fileName: 'IMG_living-room_with_balcony.jpg', mime: 'image/jpeg', width: 1600, height: 900 });
    expect(a.caption).toBe('Living room with balcony');
    expect(a.tags).toEqual(['living-room', 'balcony', 'landscape']);
    expect(a.alt).toMatch(/suggested/);
    expect(mockCaption({ fileName: 'DSC0001.jpg', mime: 'image/jpeg', width: null, height: null }).caption).toBe('Property photo');
  });
  it('stays on the mock unless LIVE_MODE and a key are set', async () => {
    const prev = { p: process.env.AI_CAPTIONS_PROVIDER, l: process.env.LIVE_MODE, k: process.env.AI_CAPTIONS_API_KEY };
    process.env.AI_CAPTIONS_PROVIDER = 'vision';
    process.env.LIVE_MODE = 'false';
    expect(captionAdapter().name).toBe('mock');
    process.env.LIVE_MODE = 'true';
    delete process.env.AI_CAPTIONS_API_KEY;
    expect(captionAdapter().name).toBe('mock');
    process.env.AI_CAPTIONS_API_KEY = 'test';
    const live = captionAdapter();
    expect(live.name).toBe('vision');
    await expect(live.caption({ fileName: 'a.jpg', mime: 'image/jpeg', width: 1, height: 1 })).rejects.toThrow(/LIVE_MODE/);
    Object.assign(process.env, { AI_CAPTIONS_PROVIDER: prev.p ?? '', LIVE_MODE: prev.l ?? 'false' });
    if (prev.k === undefined) delete process.env.AI_CAPTIONS_API_KEY;
    if (prev.p === undefined) delete process.env.AI_CAPTIONS_PROVIDER;
  });
});

describe('upload sniffing', () => {
  it('detects PDFs by magic bytes and cleans file names', async () => {
    const { looksLikePdf, cleanFileName } = await import('@/modules/cms/media/upload');
    expect(looksLikePdf(Buffer.from('%PDF-1.7\n...'))).toBe(true);
    expect(looksLikePdf(Buffer.from('<html>'))).toBe(false);
    expect(cleanFileName('../../etc/pass<wd>.jpg')).toBe('pass_wd_.jpg');
    expect(cleanFileName('C:\\Users\\me\\photo 1.jpg')).toBe('photo 1.jpg');
  });
});
