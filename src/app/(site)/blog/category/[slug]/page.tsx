import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CategoryPills, MagazineGrid } from '@/components/site/content/magazine-grid';
import { ContentPage } from '@/components/site/content/page-shell';
import { publicCategories, publicPosts } from '@/modules/cms/blog/queries';
import { siteUrl } from '@/modules/site/urls';

export async function generateStaticParams() {
  const cats = (await publicCategories('blog')).map((c) => ({ slug: c.slug }));
  return cats.length ? cats : [{ slug: 'news' }];
}

export async function generateMetadata(props: PageProps<'/blog/category/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const cat = (await publicCategories('blog')).find((c) => c.slug === slug);
  if (!cat) return {};
  return { title: `${cat.name}: blog`, description: `Posts about ${cat.name.toLowerCase()} from the Pranjal Properties team.`, alternates: { canonical: siteUrl(`/blog/category/${slug}`) } };
}

export default async function CategoryPage(props: PageProps<'/blog/category/[slug]'>) {
  const { slug } = await props.params;
  const cat = (await publicCategories('blog')).find((c) => c.slug === slug);
  if (!cat) notFound();
  const [posts, cats] = await Promise.all([publicPosts('blog', slug), publicCategories('blog')]);
  return (
    <ContentPage
      wide
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }, { name: cat.name, path: `/blog/category/${slug}` }]}
      eyebrow="Blog"
      title={cat.name}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: cat.name, url: siteUrl(`/blog/category/${slug}`) }]}
    >
      <CategoryPills cats={cats} current={slug} />
      <MagazineGrid posts={posts} />
    </ContentPage>
  );
}
