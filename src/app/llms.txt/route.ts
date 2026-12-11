import { getSiteOrg } from '@/modules/site/org';
import { localityCounts, publicListingUrls } from '@/modules/site/search-queries';
import { siteUrl } from '@/modules/site/urls';

/** /llms.txt: a plain summary for AI assistants, built only from public facts and live listing data. */
export async function GET(): Promise<Response> {
  const [org, listings, rent, buy] = await Promise.all([getSiteOrg(), publicListingUrls(), localityCounts('rent'), localityCounts('buy')]);
  const lines = [
    `# ${org.name}`,
    '',
    `> Real estate agency in Andheri West, Mumbai, for rentals, resale, commercial leasing and new projects.${org.established ? ` Established ${org.established} (per ${org.name}).` : ''}`,
    '',
    org.maharera ? `- MahaRERA registered agent: ${org.maharera.holder}, ${org.maharera.number}` : '',
    org.address ? `- Office: ${org.address}` : '',
    `- Website: ${siteUrl('/')}`,
    '',
    '## Search',
    `- [Flats for rent](${siteUrl('/rent')})`,
    `- [Flats for sale](${siteUrl('/buy')})`,
    `- [Commercial property](${siteUrl('/commercial')})`,
    `- [New projects](${siteUrl('/new-projects')})`,
    '',
    '## Areas with live rentals',
    ...rent.map((l) => `- [${l.name}: ${l.count} for rent](${siteUrl(`/rent/${l.slug}`)})`),
    '',
    '## Areas with live sale listings',
    ...buy.map((l) => `- [${l.name}: ${l.count} for sale](${siteUrl(`/buy/${l.slug}`)})`),
    '',
    '## Listings',
    ...listings.slice(0, 200).map((l) => `- [${l.code}](${siteUrl(l.href)})`),
    '',
    '## Optional',
    `- [Sitemap](${siteUrl('/sitemap.xml')})`,
    `- [Contact](${siteUrl('/contact')})`,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === ''));
  return new Response(lines.join('\n') + '\n', {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300, s-maxage=3600' },
  });
}
