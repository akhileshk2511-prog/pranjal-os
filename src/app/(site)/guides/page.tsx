import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { itemListJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';
import { publicPosts } from '@/modules/cms/blog/queries';
import { GUIDES } from './data';

export const metadata: Metadata = {
  title: 'Property guides for Mumbai buyers, tenants and owners',
  description: 'Plain-language guides on renting, buying and selling property in Mumbai: deposits, stamp duty, documents and more.',
  alternates: { canonical: siteUrl('/guides') },
};

const UPCOMING = ['Leave and licence explained', 'MahaRERA explained', 'Token amount safety', 'Buying from abroad as an NRI'];

export default async function GuidesIndex() {
  const staticSlugs = new Set(GUIDES.map((g) => g.slug));
  const dbGuides = (await publicPosts('guide')).filter((g) => !staticSlugs.has(g.slug));
  const all = [...GUIDES.map((g) => ({ href: `/guides/${g.slug}`, name: g.title })), ...dbGuides.map((g) => ({ href: g.href, name: g.title }))];
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Guides', path: '/guides' }]}
      eyebrow="Guides"
      title="Property guides"
      intro={<p>Plain-language guides for buyers, tenants and owners in Mumbai. General information, not legal advice.</p>}
      jsonLd={[itemListJsonLd(all, 'Guides')]}
      image={{ src: '/stock/interior-bedroom.webp', position: '50% 50%' }}
      wide
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="lift group flex h-full flex-col rounded-3xl bg-white p-6 ring-1 ring-sand-line sm:p-7">
              <span className="eyebrow text-crimson-600">{g.audience}</span>
              <span className="mt-3 block font-display text-h2 font-bold text-ink transition-colors group-hover:text-crimson-600">{g.title}</span>
              <span className="mt-2 block text-ui text-slate">{g.summary}</span>
            </Link>
          </li>
        ))}
        {dbGuides.map((g) => (
          <li key={g.slug}>
            <Link href={g.href} className="lift group flex h-full flex-col rounded-3xl bg-white p-6 ring-1 ring-sand-line sm:p-7">
              <span className="eyebrow text-crimson-600">{g.categoryName ?? 'Guide'}</span>
              <span className="mt-3 block font-display text-h2 font-bold text-ink transition-colors group-hover:text-crimson-600">{g.title}</span>
              {g.excerpt ? <span className="mt-2 block text-ui text-slate">{g.excerpt}</span> : null}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/calculators/documents" className="lift group flex h-full flex-col rounded-3xl bg-white p-6 ring-1 ring-sand-line sm:p-7">
            <span className="eyebrow text-crimson-600">Buyers</span>
            <span className="mt-3 block font-display text-h2 font-bold text-ink transition-colors group-hover:text-crimson-600">Documents checklist</span>
            <span className="mt-2 block text-ui text-slate">The papers to check before you buy a resale flat.</span>
          </Link>
        </li>
      </ul>
      {dbGuides.length === 0 ? (
        <>
          <p className="eyebrow mt-16 text-crimson-600">Coming soon</p>
          <h2 className="mt-3 font-display text-section font-bold tracking-display text-ink">More guides on the way</h2>
          <ul className="mt-6 flex flex-wrap gap-2">{UPCOMING.map((u) => <li key={u} className="rounded-full bg-sand px-4 py-2 text-ui font-semibold text-ink">{u}</li>)}</ul>
        </>
      ) : null}
    </ContentPage>
  );
}
