import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ContentPage } from '@/components/site/content/page-shell';
import { PostCards } from '@/modules/cms/blog/components/post-article';
import { publicCategories, publicPosts } from '@/modules/cms/blog/queries';
import { siteUrl } from '@/modules/site/urls';
import { CategoryNav } from '@/modules/cms/blog/components/category-nav';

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
  const posts = await publicPosts('blog', slug);
  return (
    <ContentPage
      wide
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }, { name: cat.name, path: `/blog/category/${slug}` }]}
      eyebrow="Blog"
      title={cat.name}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: cat.name, url: siteUrl(`/blog/category/${slug}`) }]}
    >
      <CategoryNav current={slug} />
      <PostCards posts={posts} />
    </ContentPage>
  );
}
