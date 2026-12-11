import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { buildingIndex } from '@/modules/site/content-queries';
import { siteUrl } from '@/modules/site/urls';
import { itemListJsonLd } from '@/modules/site/seo';

export const metadata: Metadata = {
  title: 'Buildings and societies in Andheri West',
  description: 'Building guides for Andheri West and nearby: facts, amenities, OC status and homes available now with Pranjal Properties.',
  alternates: { canonical: siteUrl('/buildings') },
};

export default async function BuildingsIndex() {
  const buildings = await buildingIndex();
  const groups = new Map<string, { name: string; slug: string; items: typeof buildings }>();
  for (const b of buildings) {
    const g = groups.get(b.localitySlug) ?? { name: b.localityName, slug: b.localitySlug, items: [] };
    g.items.push(b);
    groups.set(b.localitySlug, g);
  }
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Buildings', path: '/buildings' }]}
      eyebrow="Building guides"
      title="Buildings and societies"
      intro={<p>Facts, amenities and the homes we have available in each building. Live counts update as listings change.</p>}
      jsonLd={[itemListJsonLd(buildings.map((b) => ({ href: `/buildings/${b.slug}`, name: b.name })), 'Buildings')]}
    >
      {buildings.length === 0 ? <p className="text-slate">Building guides are on their way.</p> : null}
      <div className="space-y-10">
        {[...groups.values()].map((g) => (
          <section key={g.slug} aria-labelledby={`b-${g.slug}`}>
            <h2 id={`b-${g.slug}`} className="font-display text-h3 font-bold text-ink">
              <Link href={`/areas/${g.slug}`} className="hover:text-brand-600">{g.name}</Link>
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((b) => (
                <li key={b.slug}>
                  <Link href={`/buildings/${b.slug}`} className="block h-full rounded-2xl border border-line p-4 hover:border-brand-600" data-testid="building-card">
                    <span className="block font-semibold text-ink">{b.name}</span>
                    <span className="mt-1 block text-ui-sm text-slate">
                      {[b.totalFloors ? `${b.totalFloors} floors` : null, b.yearBuilt ? `built ${b.yearBuilt}` : null].filter(Boolean).join(', ') || 'Details being added'}
                    </span>
                    <span className="mt-2 block text-ui-sm font-medium text-brand-700">{b.liveListings} {b.liveListings === 1 ? 'home' : 'homes'} available</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ContentPage>
  );
}
