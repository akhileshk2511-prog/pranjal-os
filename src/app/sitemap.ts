import type { MetadataRoute } from 'next';
import { curatedSegments } from '@/components/site/search/resolve';
import { postHref, publicPostSlugs } from '@/modules/cms/blog/queries';
import { areaSlugs, buildingIndex, projectSlugs } from '@/modules/site/content-queries';
import { publishedPagePaths } from '@/modules/cms/pages/public';
import { countFor, publicListingUrls, publicLocalities } from '@/modules/site/search-queries';
import { parseSegments, pathFor, type Locality, type Purpose } from '@/modules/site/taxonomy';
import { areaPath, buildingPath, projectPath, siteUrl } from '@/modules/site/urls';

const PURPOSES: Purpose[] = ['rent', 'buy', 'commercial', 'new-projects'];
const STATIC_PAGES = ['/about', '/team', '/contact', '/reviews', '/areas', '/buildings', '/calculators', '/sell-or-rent-your-property', '/blog', '/guides'];

/** Settled reads that tolerate a lane that has not shipped its query yet. */
async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [listings, locs, areas, buildings, projects, posts] = await Promise.all([
    publicListingUrls(),
    publicLocalities(),
    safe(areaSlugs(), [] as string[]),
    safe(buildingIndex(), []),
    safe(projectSlugs(), [] as string[]),
    safe(publicPostSlugs(), [] as Awaited<ReturnType<typeof publicPostSlugs>>),
  ]);
  const locMap = new Map<string, Locality>(locs.map((l) => [l.slug, l]));

  // Landing pages: curated paths only, and only those with 3 or more live results (same rule as robotsFor).
  const landing: MetadataRoute.Sitemap = [];
  for (const purpose of PURPOSES) {
    for (const { segments } of await curatedSegments(purpose)) {
      const parsed = parseSegments(purpose, segments, locMap);
      if (!parsed.ok) continue;
      const n = await countFor(parsed.state);
      if (segments.length === 0 || n >= 3) landing.push({ url: siteUrl(pathFor(parsed.state)), changeFrequency: 'daily', priority: segments.length ? 0.7 : 0.9 });
    }
  }

  return [
    { url: siteUrl('/'), changeFrequency: 'daily', priority: 1 },
    ...landing,
    ...listings.map((l) => ({ url: siteUrl(l.href), lastModified: l.updatedAt, changeFrequency: 'weekly' as const, priority: 0.8 })),
    ...areas.map((s) => ({ url: siteUrl(areaPath(s)), changeFrequency: 'weekly' as const, priority: 0.6 })),
    ...buildings.map((b) => ({ url: siteUrl(buildingPath(b.slug)), changeFrequency: 'weekly' as const, priority: 0.5 })),
    ...projects.map((s) => ({ url: siteUrl(projectPath(s)), changeFrequency: 'weekly' as const, priority: 0.6 })),
    ...posts.map((p) => ({ url: siteUrl(postHref(p.kind, p.slug)), lastModified: p.updatedAt, changeFrequency: 'monthly' as const, priority: 0.5 })),
    ...STATIC_PAGES.map((p) => ({ url: siteUrl(p), changeFrequency: 'monthly' as const, priority: 0.4 })),
    // M12 builder pages (noindex pages stay out).
    ...(await safe(publishedPagePaths(), [])).filter((p) => !p.noindex).map((p) => ({ url: siteUrl(p.path), lastModified: p.updatedAt, changeFrequency: 'weekly' as const, priority: 0.5 })),
  ];
}
