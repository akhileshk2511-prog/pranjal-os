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
      wide
    >
      {buildings.length === 0 ? <p className="text-slate">Building guides are on their way.</p> : null}
      <div className="space-y-14">
        {[...groups.values()].map((g) => (
          <section key={g.slug} aria-labelledby={`b-${g.slug}`} className="reveal">
            <h2 id={`b-${g.slug}`} className="flex items-center gap-3 font-display text-h2 font-bold tracking-display text-ink">
              <Link href={`/areas/${g.slug}`} className="hover:text-crimson-600">{g.name}</Link>
              <span className="rounded-full bg-sand px-3 py-1 font-sans text-caption font-semibold text-slate tabular-nums">{g.items.length}</span>
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((b) => (
                <li key={b.slug}>
                  <Link href={`/buildings/${b.slug}`} className="lift group flex h-full flex-col rounded-3xl bg-white p-5 ring-1 ring-sand-line" data-testid="building-card">
                    <span className="block font-display text-h4 font-bold text-ink group-hover:text-crimson-600">{b.name}</span>
                    <span className="mt-1 block text-ui-sm text-slate">
                      {[b.totalFloors ? `${b.totalFloors} floors` : null, b.yearBuilt ? `built ${b.yearBuilt}` : null].filter(Boolean).join(', ') || 'Details being added'}
                    </span>
                    <span className="mt-4 inline-flex w-fit rounded-full bg-sand px-3 py-1 text-ui-sm font-semibold text-ink">{b.liveListings} {b.liveListings === 1 ? 'home' : 'homes'} available</span>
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
