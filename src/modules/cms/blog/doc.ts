// TipTap document helpers (pure, safe on client and server). The editor stores TipTap JSON in posts.body; the
// public site renders it on the server from this same JSON, so no editor code ever reaches a visitor.

export interface DocMark {
  type: string;
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Node and mark types the editor offers. Anything else is dropped by sanitizeDoc. */
export const ALLOWED_NODES = new Set([
  'doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'horizontalRule', 'hardBreak', 'image',
]);
export const ALLOWED_MARKS = new Set(['bold', 'italic', 'link', 'underline', 'strike']);

/** Only web, mail, phone and site-relative links. Blocks javascript:, data: and friends. */
export function safeHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const href = raw.trim();
  if (!href) return null;
  if (href.startsWith('/') && !href.startsWith('//')) return href;
  if (href.startsWith('#')) return href;
  if (/^(https?:|mailto:|tel:)/i.test(href)) return href;
  return null;
}

/** Image src must be a site path (our media) or https. */
export function safeSrc(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const src = raw.trim();
  if (src.startsWith('/') && !src.startsWith('//')) return src;
  if (/^https:\/\//i.test(src)) return src;
  return null;
}

/** Drops unknown nodes and marks, unsafe links and images, and caps heading levels to 2 to 4. */
export function sanitizeDoc(node: DocNode): DocNode {
  const clean = (n: DocNode): DocNode | null => {
    if (!n || typeof n !== 'object' || !ALLOWED_NODES.has(n.type)) return null;
    const out: DocNode = { type: n.type };
    if (n.type === 'text') {
      if (typeof n.text !== 'string' || n.text === '') return null;
      out.text = n.text;
      const marks = (n.marks ?? [])
        .filter((m) => ALLOWED_MARKS.has(m.type))
        .map((m): DocMark | null => {
          if (m.type !== 'link') return { type: m.type };
          const href = safeHref(m.attrs?.href);
          return href ? { type: 'link', attrs: { href } } : null;
        })
        .filter((m): m is DocMark => m !== null);
      if (marks.length) out.marks = marks;
      return out;
    }
    if (n.type === 'heading') {
      const level = Number(n.attrs?.level ?? 2);
      out.attrs = { level: Math.min(4, Math.max(2, Number.isFinite(level) ? level : 2)) };
    }
    if (n.type === 'image') {
      const src = safeSrc(n.attrs?.src);
      if (!src) return null;
      out.attrs = { src, alt: typeof n.attrs?.alt === 'string' ? n.attrs.alt.slice(0, 300) : '' };
      return out;
    }
    if (n.type === 'orderedList' && typeof n.attrs?.start === 'number') out.attrs = { start: n.attrs.start };
    if (n.content) {
      const kids = n.content.map(clean).filter((c): c is DocNode => c !== null);
      if (kids.length) out.content = kids;
    }
    return out;
  };
  return clean(node) ?? { ...EMPTY_DOC };
}

/** Plain text, blocks separated by blank lines. Used for search, llms-full.txt and reading time. */
export function docToText(node: DocNode): string {
  const blocks: string[] = [];
  const inline = (n: DocNode): string => {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'hardBreak') return '\n';
    return (n.content ?? []).map(inline).join('');
  };
  const walk = (n: DocNode) => {
    if (n.type === 'paragraph' || n.type === 'heading') {
      const t = inline(n).trim();
      if (t) blocks.push(t);
      return;
    }
    if (n.type === 'image') {
      const alt = typeof n.attrs?.alt === 'string' ? n.attrs.alt : '';
      if (alt) blocks.push(alt);
      return;
    }
    for (const c of n.content ?? []) walk(c);
  };
  walk(node);
  return blocks.join('\n\n');
}

export function wordCount(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

/** Reading time at 200 words a minute, at least 1 minute. */
export function readingMinutes(text: string): number {
  return Math.max(1, Math.round(wordCount(text) / 200));
}

/** H2 headings for a table of contents, with stable anchor ids. */
export function headingsOf(node: DocNode): { id: string; text: string }[] {
  const out: { id: string; text: string }[] = [];
  const seen = new Map<string, number>();
  for (const n of node.content ?? []) {
    if (n.type !== 'heading' || Number(n.attrs?.level) !== 2) continue;
    const text = docToText(n).trim();
    if (!text) continue;
    out.push({ id: anchorId(text, seen), text });
  }
  return out;
}

export function anchorId(text: string, seen: Map<string, number>): string {
  const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section';
  const n = seen.get(base) ?? 0;
  seen.set(base, n + 1);
  return n ? `${base}-${n + 1}` : base;
}

/** Builds a doc from simple text (seed data, tests). "## " lines are H2, "- " lines bullets, other lines join into
 *  paragraphs that end at a blank line, a heading or a bullet. */
export function docFromText(src: string): DocNode {
  const content: DocNode[] = [];
  let bullets: DocNode[] | null = null;
  let para: string[] = [];
  const text = (t: string): DocNode[] => [{ type: 'text', text: t }];
  const flushPara = () => {
    if (para.length) content.push({ type: 'paragraph', content: text(para.join(' ')) });
    para = [];
  };
  const flushList = () => {
    if (bullets) content.push({ type: 'bulletList', content: bullets });
    bullets = null;
  };
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
    } else if (line.startsWith('- ')) {
      flushPara();
      bullets ??= [];
      bullets.push({ type: 'listItem', content: [{ type: 'paragraph', content: text(line.slice(2).trim()) }] });
    } else if (line.startsWith('## ')) {
      flushPara();
      flushList();
      content.push({ type: 'heading', attrs: { level: 2 }, content: text(line.slice(3).trim()) });
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

/** Whether a post is live for visitors at `now`: published, or scheduled with its time passed. */
export function isLive(p: { status: string; scheduledAt: Date | string | null }, now: Date): boolean {
  if (p.status === 'published') return true;
  if (p.status === 'scheduled' && p.scheduledAt) return new Date(p.scheduledAt).getTime() <= now.getTime();
  return false;
}
