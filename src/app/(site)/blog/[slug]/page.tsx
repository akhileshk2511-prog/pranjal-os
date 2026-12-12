import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { READING } from '@/components/site/content/magazine-grid';
import { PostArticle } from '@/modules/cms/blog/components/post-article';
import { publicPost, publicPostSlugs } from '@/modules/cms/blog/queries';
import { siteUrl } from '@/modules/site/urls';

export async function generateStaticParams() {
  const slugs = (await publicPostSlugs('blog')).map((p) => ({ slug: p.slug }));
  // Cache Components needs at least one param to validate the route at build time.
  return slugs.length ? slugs : [{ slug: 'welcome' }];
}

export async function generateMetadata(props: PageProps<'/blog/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const p = await publicPost('blog', slug);
  if (!p) return {};
  const description = p.seo.description || p.excerpt || undefined;
  return {
    title: p.seo.title || p.title,
    description,
    alternates: { canonical: p.seo.canonical || siteUrl(p.href) },
    ...(p.seo.noindex ? { robots: { index: false } } : {}),
    openGraph: { type: 'article', title: p.title, description, url: siteUrl(p.href), publishedTime: p.publishedAt, ...(p.coverUrl ? { images: [p.coverUrl] } : {}) },
  };
}

export default async function BlogPost(props: PageProps<'/blog/[slug]'>) {
  const { slug } = await props.params;
  const p = await publicPost('blog', slug);
  if (!p) notFound();
  return (
    <div className={READING}>
      <PostArticle post={p} />
    </div>
  );
}
