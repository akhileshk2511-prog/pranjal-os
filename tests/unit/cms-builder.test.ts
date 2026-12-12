// M12 lane C: block registry, markdown subset, page paths, redirect rules and form validation (pure).
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { BLOCK_TYPES, BLOCKS, blockTreeSchema, defaultProps, isSafeHref, MAX_BLOCKS, publishWarnings, youtubeIdFrom } from '@/modules/cms/blocks/registry';
import { parseMarkdown, renderInline } from '@/modules/cms/blocks/markdown';
import { normalisePath, pathProblem, saveDraftInput } from '@/modules/cms/pages/schema';
import { templateBlocks } from '@/modules/cms/pages/templates';
import { findLoop, normaliseFrom, parseBulk, redirectInput } from '@/modules/cms/redirects/rules';
import { saveFormInput, validateSubmission, type FormField } from '@/modules/cms/forms/schema';
import { normaliseRequestPath } from '@/modules/cms/redirects/proxy-map';
import { parseSettings, toE164 } from '@/modules/cms/settings/schema';

describe('block registry', () => {
  it('every block type parses its own defaults', () => {
    for (const t of BLOCK_TYPES) {
      expect(BLOCKS[t].type).toBe(t);
      expect(() => BLOCKS[t].schema.parse(defaultProps(t))).not.toThrow();
    }
  });

  it('normalises props: defaults filled, unknown props dropped, unsafe links blanked', () => {
    const [b] = blockTreeSchema.parse([{ id: 'a', type: 'hero', props: { heading: 'Hi', ctaHref: 'javascript:alert(1)', evil: '<script>' } }]);
    expect(b!.props.heading).toBe('Hi');
    expect(b!.props.ctaHref).toBe('');
    expect(b!.props.align).toBe('left');
    expect('evil' in b!.props).toBe(false);
  });

  it('rejects unknown block types and too many blocks, and de-duplicates ids', () => {
    expect(blockTreeSchema.safeParse([{ id: 'a', type: 'iframe', props: {} }]).success).toBe(false);
    const many = Array.from({ length: MAX_BLOCKS + 1 }, (_, i) => ({ id: `b${i}`, type: 'spacer', props: {} }));
    expect(blockTreeSchema.safeParse(many).success).toBe(false);
    const dup = blockTreeSchema.parse([{ id: 'x', type: 'spacer', props: {} }, { id: 'x', type: 'spacer', props: {} }]);
    expect(new Set(dup.map((d) => d.id)).size).toBe(2);
  });

  it('clamps listing counts and reads YouTube links', () => {
    expect(blockTreeSchema.safeParse([{ id: 'g', type: 'listing_grid', props: { limit: 50 } }]).success).toBe(false);
    expect(youtubeIdFrom('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3')).toBe('dQw4w9WgXcQ');
    expect(youtubeIdFrom('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeIdFrom('not a video')).toBe('');
  });

  it('safe links allow site paths, https, tel and mailto only', () => {
    expect(isSafeHref('/rent')).toBe(true);
    expect(isSafeHref('https://example.com')).toBe(true);
    expect(isSafeHref('tel:+919000000001')).toBe(true);
    expect(isSafeHref('//evil.example')).toBe(false);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('data:text/html,x')).toBe(false);
  });

  it('publish warnings flag missing headings, alt text and forms', () => {
    expect(publishWarnings([])).toContain('The page has no blocks yet');
    const w = publishWarnings(blockTreeSchema.parse([{ id: 'i', type: 'image', props: { src: '/x.jpg' } }, { id: 'f', type: 'form', props: {} }]));
    expect(w.join(' ')).toMatch(/main heading/);
    expect(w).toContain('An image has no description');
    expect(w).toContain('A form block has no form picked');
    expect(publishWarnings(templateBlocks('landing', 'Rent in Versova'))).toEqual([]);
  });

  it('templates produce valid trees', () => {
    for (const t of ['blank', 'landing', 'campaign'] as const) expect(blockTreeSchema.safeParse(templateBlocks(t, 'T')).success).toBe(true);
  });
});

describe('markdown subset', () => {
  it('parses headings, paragraphs and lists', () => {
    const nodes = parseMarkdown('## Title\nIntro line\n\n- one\n- two\n\nLast para');
    expect(nodes.map((n) => n.kind)).toEqual(['h2', 'p', 'ul', 'p']);
    expect(nodes[2]).toEqual({ kind: 'ul', items: ['one', 'two'] });
  });

  it('renders bold and safe links, and shows unsafe links as text', () => {
    const out = renderInline('Go **now** to [rent](/rent) not [x](javascript:alert(1))');
    const els = out.filter((n): n is ReactElement<{ href?: string; children?: unknown }> => typeof n === 'object' && n !== null);
    expect(els.some((e) => e.type === 'strong')).toBe(true);
    const links = els.filter((e) => e.type === 'a');
    expect(links).toHaveLength(1);
    expect(links[0]!.props.href).toBe('/rent');
    expect(out).toContain('x');
  });
});

describe('page paths', () => {
  it('normalises and validates', () => {
    expect(normalisePath(' Diwali Offers/2026 ')).toBe('/diwali-offers/2026');
    expect(pathProblem('/')).toMatch(/home page/);
    expect(pathProblem('/rent/special')).toMatch(/used by another part/);
    expect(pathProblem('/app/x')).toMatch(/used by another part/);
    expect(pathProblem('/a/b/c/d/e')).toMatch(/up to 4/);
    expect(pathProblem('/lp/rent-in-versova')).toBeNull();
  });

  it('draft input rejects bad SEO lengths', () => {
    const r = saveDraftInput.safeParse({ id: '01936b2e-7a7b-7c3d-8e4f-0123456789ab', title: 'X page', path: '/lp/x', blocks: [], seo: { title: 'x'.repeat(80) } });
    expect(r.success).toBe(false);
  });
});

describe('redirect rules', () => {
  it('normalises paths', () => {
    expect(normaliseFrom('https://pranjal.example/Old-Page/?utm=1')).toBe('/old-page');
    expect(normaliseFrom('old')).toBe('/old');
    expect(normaliseRequestPath('/Old-Page/')).toBe('/old-page');
  });

  it('refuses self, home, app paths and bad targets', () => {
    expect(redirectInput.safeParse({ fromPath: '/a', toPath: '/a' }).success).toBe(false);
    expect(redirectInput.safeParse({ fromPath: '/', toPath: '/a' }).success).toBe(false);
    expect(redirectInput.safeParse({ fromPath: '/app/leads', toPath: '/a' }).success).toBe(false);
    expect(redirectInput.safeParse({ fromPath: '/a', toPath: 'http://insecure.example' }).success).toBe(false);
    expect(redirectInput.safeParse({ fromPath: '/a', toPath: '/b', statusCode: 410 }).success).toBe(false);
    expect(redirectInput.parse({ fromPath: '/A', toPath: 'https://example.com/x' })).toMatchObject({ fromPath: '/a', toPath: 'https://example.com/x', statusCode: 301 });
  });

  it('finds loops through chains', () => {
    const rules = [{ fromPath: '/b', toPath: '/c' }, { fromPath: '/c', toPath: '/a' }];
    expect(findLoop(rules, { fromPath: '/a', toPath: '/b' })).toEqual(['/a', '/b', '/c', '/a']);
    expect(findLoop(rules, { fromPath: '/x', toPath: '/b' })).toBeNull();
  });

  it('parses pasted lines', () => {
    expect(parseBulk('# comment\n/old /new\n/promo,/rent,302\n\nbad')).toEqual([
      { fromPath: '/old', toPath: '/new', statusCode: 301 },
      { fromPath: '/promo', toPath: '/rent', statusCode: 302 },
    ]);
  });
});

describe('forms', () => {
  const fields: FormField[] = [
    { name: 'name', label: 'Your name', type: 'text', required: true, mapTo: 'name' },
    { name: 'phone', label: 'Mobile', type: 'phone', required: true, mapTo: 'phone' },
    { name: 'email', label: 'Email', type: 'email', required: false, mapTo: 'email' },
    { name: 'goal', label: 'Looking to', type: 'select', required: false, mapTo: 'intent', options: ['Rent', 'Buy'] },
    { name: 'bhk', label: 'Size', type: 'select', required: false, mapTo: 'none', options: ['2 BHK', '3 BHK'] },
    { name: 'note', label: 'Message', type: 'textarea', required: false, mapTo: 'message' },
  ];

  it('maps a valid submission to lead fields and folds extras into the message', () => {
    const r = validateSubmission(fields, { name: 'Test Person', phone: '90000 01234', goal: 'Rent', bhk: '2 BHK', note: 'Near the metro' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.mapped).toMatchObject({ name: 'Test Person', phone: '90000 01234', intent: 'rent' });
    expect(r.mapped.message).toBe('Near the metro\nSize: 2 BHK');
  });

  it('reports per-field errors', () => {
    const r = validateSubmission(fields, { name: '', phone: '123', email: 'nope', goal: 'Lease' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(['email', 'goal', 'name', 'phone']);
  });

  it('form definitions must map one required name and one required phone, and need consent text', () => {
    const base = { key: 'test_form', name: 'X form', consentText: 'I agree that the team may contact me about this.', fields };
    expect(saveFormInput.safeParse(base).success).toBe(true);
    expect(saveFormInput.safeParse({ ...base, fields: fields.filter((f) => f.mapTo !== 'phone') }).success).toBe(false);
    expect(saveFormInput.safeParse({ ...base, fields: fields.map((f) => (f.mapTo === 'name' ? { ...f, required: false } : f)) }).success).toBe(false);
    expect(saveFormInput.safeParse({ ...base, consentText: 'ok' }).success).toBe(false);
    expect(saveFormInput.safeParse({ ...base, fields: [...fields, { ...fields[0]!, mapTo: 'none' }] }).success).toBe(false);
  });
});

describe('site settings', () => {
  it('fills blanks and ignores bad stored values', () => {
    const s = parseSettings([{ key: 'contact', value: { phone: '98200 12345', email: 'bad' } }, { key: 'announcement', value: { enabled: true, text: 'Closed on Sunday' } }]);
    expect(s.contact.phone).toBe('');
    expect(s.announcement).toEqual({ enabled: true, text: 'Closed on Sunday', href: '' });
    expect(toE164('98200 12345')).toBe('+919820012345');
  });
});
