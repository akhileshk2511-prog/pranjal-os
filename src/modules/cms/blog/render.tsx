// Server renderer for TipTap JSON. Plain React elements, no editor code shipped to visitors.
// Input is sanitised again here so an old or hand-edited row can never inject a script link.
import type * as React from 'react';
import { anchorId, sanitizeDoc, type DocMark, type DocNode } from './doc';

function withMarks(text: React.ReactNode, marks: DocMark[] | undefined, key: string): React.ReactNode {
  let out = text;
  for (const [i, m] of (marks ?? []).entries()) {
    const k = `${key}-m${i}`;
    if (m.type === 'bold') out = <strong key={k}>{out}</strong>;
    else if (m.type === 'italic') out = <em key={k}>{out}</em>;
    else if (m.type === 'underline') out = <u key={k}>{out}</u>;
    else if (m.type === 'strike') out = <s key={k}>{out}</s>;
    else if (m.type === 'link') {
      const href = String(m.attrs?.href ?? '');
      const external = /^https?:/i.test(href);
      out = (
        <a key={k} href={href} className="font-medium text-brand-600 underline underline-offset-2 hover:text-brand-700" {...(external ? { rel: 'noopener nofollow', target: '_blank' } : {})}>
          {out}
        </a>
      );
    }
  }
  return out;
}

export function DocRenderer({ doc }: { doc: DocNode }) {
  const clean = sanitizeDoc(doc);
  const seen = new Map<string, number>();
  const plain = (n: DocNode): string => (n.type === 'text' ? (n.text ?? '') : (n.content ?? []).map(plain).join(''));

  const render = (n: DocNode, key: string): React.ReactNode => {
    const kids = () => (n.content ?? []).map((c, i) => render(c, `${key}.${i}`));
    switch (n.type) {
      case 'doc':
        return <>{kids()}</>;
      case 'text':
        return <span key={key}>{withMarks(n.text, n.marks, key)}</span>;
      case 'hardBreak':
        return <br key={key} />;
      case 'paragraph':
        return <p key={key}>{kids()}</p>;
      case 'heading': {
        const level = Number(n.attrs?.level ?? 2);
        if (level === 2) {
          const id = anchorId(plain(n).trim(), seen);
          return <h2 key={key} id={id} className="scroll-mt-24 pt-4 font-display text-h3 font-bold text-ink">{kids()}</h2>;
        }
        if (level === 3) return <h3 key={key} className="pt-2 font-display text-h4 font-bold text-ink">{kids()}</h3>;
        return <h4 key={key} className="pt-2 font-semibold text-ink">{kids()}</h4>;
      }
      case 'bulletList':
        return <ul key={key} className="list-disc space-y-1 pl-5">{kids()}</ul>;
      case 'orderedList':
        return <ol key={key} start={typeof n.attrs?.start === 'number' ? n.attrs.start : undefined} className="list-decimal space-y-1 pl-5">{kids()}</ol>;
      case 'listItem':
        return <li key={key} className="[&>p]:m-0">{kids()}</li>;
      case 'blockquote':
        return <blockquote key={key} className="border-l-4 border-brand-600/40 pl-4 italic text-slate">{kids()}</blockquote>;
      case 'horizontalRule':
        return <hr key={key} className="my-6 border-line" />;
      case 'image':
        return (
          // eslint-disable-next-line @next/next/no-img-element -- CMS images are already sized variants from our media pipeline
          <img key={key} src={String(n.attrs?.src)} alt={String(n.attrs?.alt ?? '')} loading="lazy" decoding="async" className="my-4 h-auto w-full rounded-xl" />
        );
      default:
        return null;
    }
  };
  return <div className="space-y-4 text-body text-ink" data-testid="post-body">{render(clean, 'd')}</div>;
}
