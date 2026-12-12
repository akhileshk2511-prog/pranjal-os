// JSON-LD for posts and guides (sitemap.md: Article with author Person and publisher). Pure.
export interface ArticleLdInput {
  title: string;
  description: string | null;
  url: string;
  publishedAt: string;
  updatedAt: string;
  authorName: string | null;
  imageUrl: string | null;
  publisherName: string;
  publisherLogo: string | null;
  wordCount?: number;
  section?: string | null;
}

export function articleJsonLd(p: ArticleLdInput): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: p.title.slice(0, 110),
    ...(p.description ? { description: p.description } : {}),
    url: p.url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': p.url },
    datePublished: p.publishedAt,
    dateModified: p.updatedAt > p.publishedAt ? p.updatedAt : p.publishedAt,
    author: p.authorName ? { '@type': 'Person', name: p.authorName } : { '@type': 'Organization', name: p.publisherName },
    publisher: { '@type': 'Organization', name: p.publisherName, ...(p.publisherLogo ? { logo: { '@type': 'ImageObject', url: p.publisherLogo } } : {}) },
    ...(p.imageUrl ? { image: [p.imageUrl] } : {}),
    ...(p.wordCount ? { wordCount: p.wordCount } : {}),
    ...(p.section ? { articleSection: p.section } : {}),
    inLanguage: 'en-IN',
  };
}

/** Absolute URL for an image path that may already be absolute. */
export function absolute(url: string | null, base: (path: string) => string): string | null {
  if (!url) return null;
  return /^https?:\/\//.test(url) ? url : base(url);
}
