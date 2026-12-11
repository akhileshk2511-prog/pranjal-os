import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { areaIndex } from '@/modules/site/content-queries';
import { siteUrl } from '@/modules/site/urls';
import { itemListJsonLd } from '@/modules/site/seo';

export const metadata: Metadata = {
  title: 'Area guides: Andheri West and nearby',
  description: 'Neighbourhood guides for Lokhandwala, Oshiwara, Versova, Four Bungalows, Veera Desai Road, Juhu and more, with live rents and prices.',
  alternates: { canonical: siteUrl('/areas') },
};

export default async function AreasPage() {
  const areas = await areaIndex();
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Areas', path: '/areas' }];
  const guides = areas.filter((a) => a.hasGuide);
  const others = areas.filter((a) => !a.hasGuide);
  return (
    <ContentPage
      crumbs={crumbs}
      title="Area guides"
      intro="Where to live in Andheri West and nearby, from the team that has worked these streets since 2007 (per Pranjal). Rents and prices on each guide come from our live listings."
      jsonLd={[itemListJsonLd(areas.map((a) => ({ href: `/areas/${a.slug}`, name: a.name })), 'Area guides')]}
      wide
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((a) => (
          <li key={a.slug}>
            <Link href={`/areas/${a.slug}`} className="flex h-full flex-col rounded-2xl border border-line p-5 transition-shadow hover:shadow-md" data-testid="area-card">
              <h2 className="font-display text-h4 font-bold text-ink">{a.name}{a.parentName ? <span className="font-normal text-slate">, {a.parentName}</span> : null}</h2>
              {a.intro ? <p className="mt-2 line-clamp-3 text-slate">{a.intro}</p> : null}
              <p className="mt-auto pt-4 text-ui-sm tabular-nums text-ink">{a.rentCount} for rent · {a.buyCount} for sale</p>
            </Link>
          </li>
        ))}
      </ul>
      {others.length ? (
        <section className="mt-10" aria-labelledby="more-h">
          <h2 id="more-h" className="font-display text-h3 font-bold text-ink">More areas</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {others.map((a) => (
              <li key={a.slug}>
                <Link href={`/areas/${a.slug}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 hover:border-brand-600">
                  {a.name} <span className="tabular-nums text-slate">{a.rentCount + a.buyCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </ContentPage>
  );
}
