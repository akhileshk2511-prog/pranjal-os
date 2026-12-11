// Typed cache tag helpers (architecture.md section 12). Never build tag strings by hand.
export const tags = {
  orgSite: (orgId: string) => `org:${orgId}:site`,
  listing: (listingId: string) => `listing:${listingId}`,
  listingsSearch: (purpose: 'buy' | 'rent' | 'commercial' | 'projects') => `listings:search:${purpose}`,
  locality: (slug: string) => `locality:${slug}`,
  building: (slug: string) => `building:${slug}`,
  project: (slug: string) => `project:${slug}`,
  page: (pageId: string) => `page:${pageId}`,
  post: (slug: string) => `post:${slug}`,
  posts: () => 'posts',
  reviews: () => 'reviews',
  sitemap: (kind: 'listings' | 'areas' | 'buildings' | 'projects' | 'posts' | 'pages') => `sitemap:${kind}`,
} as const;
