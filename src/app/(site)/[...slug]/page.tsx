// Builder pages (M12). Any path not taken by a coded route lands here. Published pages are prebuilt
// and cached per path; publishing expires the path's tag. Unknown paths are a real 404.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BlockRenderer } from '@/modules/cms/blocks/render';
import { getPublishedPage, publishedPagePaths } from '@/modules/cms/pages/public';
import { getSiteOrg } from '@/modules/site/org';
import { siteUrl } from '@/modules/site/urls';

type Props = PageProps<'/[...slug]'>;

export async function generateStaticParams() {
  const paths = await publishedPagePaths();
  // Next needs at least one entry to prerender the route; a placeholder 404s.
  return paths.length ? paths.map((p) => ({ slug: p.path.slice(1).split('/') })) : [{ slug: ['__none'] }];
}

function toPath(slug: string[]): string {
  return `/${slug.map((s) => decodeURIComponent(s).toLowerCase()).join('/')}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublishedPage(toPath(slug));
  if (!page) return { title: 'Page not found', robots: { index: false } };
  return {
    title: page.seo.title || page.title,
    ...(page.seo.description ? { description: page.seo.description } : {}),
    alternates: { canonical: siteUrl(page.path) },
    robots: page.seo.noindex ? { index: false, follow: true } : undefined,
    openGraph: { title: page.seo.title || page.title, ...(page.seo.description ? { description: page.seo.description } : {}), url: siteUrl(page.path) },
  };
}

export default async function BuilderPage({ params }: Props) {
  const { slug } = await params;
  const path = toPath(slug);
  if (path.length > 200) notFound();
  const page = await getPublishedPage(path);
  if (!page) notFound();
  const org = await getSiteOrg();
  return (
    <article data-cms-page={page.id}>
      <BlockRenderer blocks={page.blocks} ctx={{ org, pagePath: page.path }} />
    </article>
  );
}
