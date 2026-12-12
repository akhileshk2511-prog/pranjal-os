import Link from 'next/link';
import type * as React from 'react';
import { formatDate } from '@/lib/format';

export interface MagazinePost {
  href: string;
  title: string;
  excerpt: string | null;
  publishedAt: string;
  readingMinutes: number | null;
  categoryName: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
}

function Meta({ p, light = false }: { p: MagazinePost; light?: boolean }) {
  return (
    <span className={`block text-caption ${light ? 'text-white/70' : 'text-slate'}`}>
      {formatDate(p.publishedAt)}{p.readingMinutes ? `, ${p.readingMinutes} min read` : ''}
    </span>
  );
}

function Cover({ p, eager, className }: { p: MagazinePost; eager: boolean; className: string }) {
  return p.coverUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP variant from the media pipeline
    <img
      src={p.coverUrl}
      alt={p.coverAlt ?? ''}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      width={960}
      height={540}
      className={`${className} object-cover transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100`}
    />
  ) : (
    <span aria-hidden className={`${className} block bg-gradient-to-br from-sand to-ivory`} />
  );
}

/** Editorial blog grid: a big lead story, then a 3-column grid. Server component, no JS. */
export function MagazineGrid({ posts }: { posts: MagazinePost[] }) {
  const [lead, ...rest] = posts;
  if (!lead) return null;
  return (
    <div data-testid="post-cards">
      <Link href={lead.href} className="reveal group relative grid overflow-hidden rounded-[2rem] bg-navy text-white lg:grid-cols-[1.4fr_1fr]">
        <span className="relative block aspect-[16/10] overflow-hidden lg:aspect-auto lg:min-h-[26rem]">
          <Cover p={lead} eager className="absolute inset-0 size-full" />
        </span>
        <span className="flex flex-col justify-end gap-3 p-7 sm:p-10">
          <span className="eyebrow text-brass">{lead.categoryName ?? 'Latest'}</span>
          <span className="font-display text-section font-bold tracking-display text-balance">{lead.title}</span>
          {lead.excerpt ? <span className="line-clamp-3 text-body-lg text-white/75">{lead.excerpt}</span> : null}
          <Meta p={lead} light />
          <span className="mt-3 inline-flex w-fit items-center gap-2 rounded-full bg-white px-5 py-2.5 text-ui font-bold text-navy transition-transform duration-300 group-hover:translate-x-1">
            Read the story
            <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </span>
        </span>
      </Link>
      {rest.length ? (
        <ul className="mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {rest.map((p, i) => (
            <li key={p.href} className="reveal" style={{ '--d': i % 3 } as React.CSSProperties}>
              <Link href={p.href} className="group block">
                <span className="relative block aspect-[16/10] overflow-hidden rounded-3xl bg-sand">
                  <Cover p={p} eager={i < 3} className="absolute inset-0 size-full" />
                  {p.categoryName ? (
                    <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-caption font-semibold text-ink backdrop-blur">{p.categoryName}</span>
                  ) : null}
                </span>
                <span className="mt-4 block font-display text-h3 font-bold leading-snug text-ink transition-colors group-hover:text-crimson-600">{p.title}</span>
                {p.excerpt ? <span className="mt-2 line-clamp-2 block text-ui text-slate">{p.excerpt}</span> : null}
                <span className="mt-3 block"><Meta p={p} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Pill category links styled for the new look (wraps the CMS category list data). */
export function CategoryPills({ cats, current }: { cats: { slug: string; name: string; count: number }[]; current?: string }) {
  if (!cats.length) return null;
  const cls = (on: boolean) =>
    `inline-flex min-h-10 items-center rounded-full px-4 text-ui font-semibold transition-colors ${on ? 'bg-navy text-white' : 'bg-white text-ink ring-1 ring-sand-line hover:bg-sand'}`;
  return (
    <nav aria-label="Categories" className="mb-10">
      <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        <li className="shrink-0"><Link href="/blog" className={cls(!current)} aria-current={!current ? 'page' : undefined}>All posts</Link></li>
        {cats.map((c) => (
          <li key={c.slug} className="shrink-0">
            <Link href={`/blog/category/${c.slug}`} className={cls(current === c.slug)} aria-current={current === c.slug ? 'page' : undefined}>
              {c.name} <span className="ml-1.5 opacity-60 tabular-nums">{c.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Reading typography for CMS article bodies (applied around DocRenderer output). */
export const READING =
  '[&_[data-testid=post-body]]:space-y-6 [&_[data-testid=post-body]]:text-[1.125rem] [&_[data-testid=post-body]]:leading-[1.8] [&_[data-testid=post-body]>p:first-child]:text-[1.25rem] [&_[data-testid=post-body]>p:first-child]:text-ink [&_[data-testid=post-body]_h2]:pt-8 [&_[data-testid=post-body]_h2]:text-[1.75rem] [&_[data-testid=post-body]_h2]:tracking-display [&_[data-testid=post-body]_h3]:pt-4 [&_[data-testid=post-body]_h3]:text-h3 [&_[data-testid=post-body]_blockquote]:rounded-r-2xl [&_[data-testid=post-body]_blockquote]:border-crimson-600 [&_[data-testid=post-body]_blockquote]:bg-ivory [&_[data-testid=post-body]_blockquote]:py-4 [&_[data-testid=post-body]_blockquote]:pr-4 [&_[data-testid=post-body]_blockquote]:font-display [&_[data-testid=post-body]_blockquote]:text-h4 [&_[data-testid=post-body]_blockquote]:not-italic [&_[data-testid=post-body]_blockquote]:text-ink [&_[data-testid=post-body]_li::marker]:text-crimson-600 [&_[data-testid=post-body]_img]:rounded-3xl [&_article]:mx-auto';
