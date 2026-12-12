import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { PostCards } from '@/modules/cms/blog/components/post-article';
import { CategoryNav } from '@/modules/cms/blog/components/category-nav';
import { publicPosts } from '@/modules/cms/blog/queries';
import { itemListJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

export async function generateMetadata(): Promise<Metadata> {
  const posts = await publicPosts('blog');
  return {
    title: 'Blog: notes on Mumbai property',
    description: 'Notes on renting, buying and selling property in Andheri West and nearby areas of Mumbai.',
    alternates: { canonical: siteUrl('/blog') },
    ...(posts.length ? {} : { robots: { index: false } }),
  };
}

export default async function BlogIndex() {
  const posts = await publicPosts('blog');
  return (
    <ContentPage
      wide
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }]}
      eyebrow="Blog"
      title="From the team"
      intro={<p>Notes on the Mumbai property market, renting and buying. For step-by-step help, see our <Link className="text-brand-600 underline" href="/guides">guides</Link>.</p>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'Blog', name: 'Pranjal Properties blog', url: siteUrl('/blog') }, itemListJsonLd(posts.map((p) => ({ href: p.href, name: p.title })), 'Blog posts')]}
    >
      <CategoryNav />
      {posts.length ? (
        <PostCards posts={posts} />
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center">
          <p className="font-semibold text-ink">Posts are on their way.</p>
          <p className="mt-2 text-ui-sm text-slate">Meanwhile, read our <Link className="text-brand-600 underline" href="/guides">guides</Link> and <Link className="text-brand-600 underline" href="/areas">area guides</Link>.</p>
        </div>
      )}
    </ContentPage>
  );
}
