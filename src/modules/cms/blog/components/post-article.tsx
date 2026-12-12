// Public post and guide page body (server component). Renders TipTap JSON to plain HTML: no editor JS.
import Link from 'next/link';
import { FaqList } from '@/components/site/content/faq-list';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { ListingGrid } from '@/components/site/listing-card';
import { formatDate } from '@/lib/format';
import { faqJsonLd, type JsonLdObject } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';
import { headingsOf, wordCount } from '../doc';
import type { PublicPost } from '../queries';
import { DocRenderer } from '../render';
import { absolute, articleJsonLd } from '../seo';

export function PostArticle({ post }: { post: PublicPost }) {
  const isGuide = post.kind === 'guide';
  const hub = isGuide ? { name: 'Guides', path: '/guides' } : { name: 'Blog', path: '/blog' };
  const crumbs = [{ name: 'Home', path: '/' }, hub, { name: post.title, path: post.href }];
  const toc = headingsOf(post.body);
  const article = articleJsonLd({
    title: post.title, description: post.seo.description || post.excerpt, url: siteUrl(post.href), publishedAt: post.publishedAt, updatedAt: post.updatedAt,
    authorName: post.authorName, imageUrl: absolute(post.coverUrl, siteUrl), publisherName: 'Pranjal Properties',
    publisherLogo: siteUrl('/brand/PranjalProperties_icon_P.png'), wordCount: wordCount(post.bodyText), section: post.categoryName,
  }) as JsonLdObject;
  return (
    <ContentPage
      crumbs={crumbs}
      eyebrow={post.categoryName ?? (isGuide ? 'Guide' : 'Blog')}
      title={post.title}
      intro={
        <>
          {post.excerpt ? <p>{post.excerpt}</p> : null}
          <p className="mt-2 text-ui-sm" data-testid="post-meta">
            {post.authorName ? <>By {post.authorName}{post.authorTitle ? `, ${post.authorTitle}` : ''}. </> : null}
            {formatDate(post.publishedAt)}
            {post.readingMinutes ? `, ${post.readingMinutes} min read` : ''}
            {isGuide ? '. General information, not legal advice.' : ''}
          </p>
        </>
      }
      jsonLd={[article, ...(post.faqs.length ? [faqJsonLd(post.faqs)] : [])]}
      aside={
        toc.length >= 3 ? (
          <nav aria-label="On this page" className="hidden rounded-2xl border border-line p-5 lg:block">
            <p className="text-caption font-semibold uppercase tracking-wide text-slate">On this page</p>
            <ul className="mt-2 space-y-1.5 text-ui-sm">
              {toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-ink hover:text-brand-600">{h.text}</a></li>)}
            </ul>
          </nav>
        ) : undefined
      }
    >
      {post.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP variant from the media pipeline
        <img src={post.coverUrl} alt={post.coverAlt ?? ''} fetchPriority="high" decoding="async" width={960} height={540} className="mb-8 aspect-[16/9] w-full rounded-2xl object-cover" />
      ) : null}
      <article className="max-w-3xl">
        <DocRenderer doc={post.body} />
      </article>
      {post.faqs.length ? <Section id="faqs" title="Questions"><FaqList faqs={post.faqs} /></Section> : null}
      {post.related.length ? (
        <Section id="homes" title="Homes mentioned in this post">
          <ListingGrid listings={post.related} />
        </Section>
      ) : null}
      {post.areas.length ? (
        <Section id="areas" title="Area guides">
          <ul className="flex flex-wrap gap-2">
            {post.areas.map((a) => (
              <li key={a.slug}><Link href={`/areas/${a.slug}`} className="inline-block rounded-full border border-line px-3 py-1 text-ui-sm text-ink hover:border-brand-600">{a.name}</Link></li>
            ))}
          </ul>
        </Section>
      ) : null}
      <p className="pt-6"><Link href="/contact" className="font-semibold text-brand-600 hover:underline">Ask us a question</Link></p>
    </ContentPage>
  );
}

export function PostCards({ posts }: { posts: { href: string; title: string; excerpt: string | null; publishedAt: string; readingMinutes: number | null; categoryName: string | null; coverUrl: string | null; coverAlt: string | null }[] }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="post-cards">
      {posts.map((p, i) => (
        <li key={p.href}>
          <Link href={p.href} className="group block h-full overflow-hidden rounded-2xl border border-line hover:border-brand-600">
            {p.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP variant from the media pipeline
              <img src={p.coverUrl} alt={p.coverAlt ?? ''} loading={i < 3 ? 'eager' : 'lazy'} decoding="async" width={480} height={270} className="aspect-[16/9] w-full object-cover" />
            ) : (
              <span aria-hidden className="block aspect-[16/9] w-full bg-gradient-to-br from-brand-50 to-white" />
            )}
            <span className="block p-5">
              {p.categoryName ? <span className="text-caption font-semibold uppercase tracking-wide text-brand-700">{p.categoryName}</span> : null}
              <span className="mt-1 block font-display text-h4 font-bold text-ink group-hover:text-brand-700">{p.title}</span>
              {p.excerpt ? <span className="mt-1 line-clamp-3 block text-ui-sm text-slate">{p.excerpt}</span> : null}
              <span className="mt-3 block text-caption text-slate">{formatDate(p.publishedAt)}{p.readingMinutes ? `, ${p.readingMinutes} min read` : ''}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
