import type { MetadataRoute } from 'next';
import { siteUrl } from '@/modules/site/urls';

export default function robots(): MetadataRoute.Robots {
  // Staging and preview deployments set SITE_NOINDEX=true so they are never crawled.
  if (process.env.SITE_NOINDEX === 'true') {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        // Private apps, APIs and filter permutations (sort, map view) stay out of the crawl.
        disallow: ['/app', '/portal', '/kiosk', '/api/', '/login', '/saved', '/*?*sort=', '/*?*view=map'],
      },
    ],
    sitemap: siteUrl('/sitemap.xml'),
    host: siteUrl('/'),
  };
}
