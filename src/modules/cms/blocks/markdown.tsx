// Tiny, safe markdown subset for text blocks: ## and ### headings, paragraphs, "- " lists, **bold** and
// [links](/path). Produces React elements (never raw HTML), so pasted markup is shown as text.
import * as React from 'react';
import { isSafeHref } from './registry';

export type MdNode =
  | { kind: 'h2' | 'h3' | 'p'; text: string }
  | { kind: 'ul'; items: string[] };

export function parseMarkdown(src: string): MdNode[] {
  const out: MdNode[] = [];
  const chunks = src.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const chunk of chunks) {
    const lines = chunk.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    let para: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (para.length) out.push({ kind: 'p', text: para.join('\n') });
      if (list.length) out.push({ kind: 'ul', items: list });
      para = [];
      list = [];
    };
    for (const line of lines) {
      const l = line.trim();
      if (l.startsWith('### ')) {
        flush();
        out.push({ kind: 'h3', text: l.slice(4) });
      } else if (l.startsWith('## ')) {
        flush();
        out.push({ kind: 'h2', text: l.slice(3) });
      } else if (/^[-*] /.test(l)) {
        if (para.length) {
          out.push({ kind: 'p', text: para.join('\n') });
          para = [];
        }
        list.push(l.slice(2));
      } else {
        if (list.length) {
          out.push({ kind: 'ul', items: list });
          list = [];
        }
        para.push(l);
      }
    }
    flush();
  }
  return out;
}

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function renderInline(text: string, keyPrefix = 'i'): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let n = 0;
  const pushText = (s: string) => {
    const parts = s.split('\n');
    parts.forEach((p, i) => {
      if (i > 0) nodes.push(<br key={`${keyPrefix}-br-${n++}`} />);
      if (p) nodes.push(p);
    });
  };
  for (const m of text.matchAll(INLINE)) {
    pushText(text.slice(last, m.index));
    if (m[1] !== undefined) nodes.push(<strong key={`${keyPrefix}-${n++}`}>{m[1]}</strong>);
    else {
      const href = m[3]!;
      if (isSafeHref(href)) {
        const external = /^https?:/i.test(href);
        nodes.push(
          <a key={`${keyPrefix}-${n++}`} href={href} className="font-medium text-primary underline underline-offset-4" {...(external ? { rel: 'noopener nofollow', target: '_blank' } : {})}>
            {m[2]}
          </a>,
        );
      } else nodes.push(m[2]);
    }
    last = (m.index ?? 0) + m[0].length;
  }
  pushText(text.slice(last));
  return nodes;
}

export function Markdown({ source }: { source: string }) {
  return (
    <>
      {parseMarkdown(source).map((node, i) => {
        switch (node.kind) {
          case 'h2':
            return <h2 key={i} className="mt-8 text-h3 font-semibold text-ink first:mt-0">{renderInline(node.text, `h${i}`)}</h2>;
          case 'h3':
            return <h3 key={i} className="mt-6 text-body-lg font-semibold text-ink first:mt-0">{renderInline(node.text, `h${i}`)}</h3>;
          case 'ul':
            return (
              <ul key={i} className="mt-4 list-disc space-y-1 pl-6 text-body text-slate">
                {node.items.map((it, j) => <li key={j}>{renderInline(it, `l${i}-${j}`)}</li>)}
              </ul>
            );
          default:
            return <p key={i} className="mt-4 text-body leading-relaxed text-slate first:mt-0">{renderInline(node.text, `p${i}`)}</p>;
        }
      })}
    </>
  );
}
