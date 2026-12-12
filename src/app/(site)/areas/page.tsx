import type { Metadata } from 'next';
import type * as React from 'react';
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
      eyebrow="Neighbourhoods"
      jsonLd={[itemListJsonLd(areas.map((a) => ({ href: `/areas/${a.slug}`, name: a.name })), 'Area guides')]}
      image={{ src: '/stock/mumbai-seaface.webp', position: '50% 45%' }}
      wide
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {guides.map((a, i) => (
          <li key={a.slug} className={`reveal-scale ${i === 0 ? 'sm:col-span-2 lg:row-span-2' : ''}`} style={{ '--d': i % 3 } as React.CSSProperties}>
            <Link
              href={`/areas/${a.slug}`}
              className={`group relative flex h-full flex-col overflow-hidden rounded-3xl p-6 transition-colors duration-500 sm:p-7 ${i === 0 ? 'min-h-[20rem] bg-navy text-white' : 'bg-sand text-ink hover:bg-navy hover:text-white'}`}
              data-testid="area-card"
            >
              <span className="flex items-start justify-between gap-4">
                <h2 className={`font-display font-bold tracking-display ${i === 0 ? 'text-section' : 'text-h2'}`}>
                  {a.name}{a.parentName ? <span className="block text-ui font-medium opacity-70">{a.parentName}</span> : null}
                </h2>
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/20 transition-transform duration-500 group-hover:-rotate-45">
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </span>
              </span>
              {a.intro ? <p className={`mt-3 opacity-75 ${i === 0 ? 'line-clamp-5 max-w-lg text-body-lg' : 'line-clamp-3'}`}>{a.intro}</p> : null}
              <span className="mt-auto flex flex-wrap gap-2 pt-6 text-ui-sm tabular-nums">
                <span className="rounded-full bg-white/85 px-3 py-1 font-semibold text-ink">{a.rentCount} for rent</span>
                <span className="rounded-full bg-white/85 px-3 py-1 font-semibold text-ink">{a.buyCount} for sale</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {others.length ? (
        <section className="reveal mt-16" aria-labelledby="more-h">
          <p className="eyebrow text-crimson-600">Also covered</p>
          <h2 id="more-h" className="mt-3 font-display text-section font-bold tracking-display text-ink">More areas</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {others.map((a) => (
              <li key={a.slug}>
                <Link href={`/areas/${a.slug}`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sand-line bg-white px-5 font-display font-semibold text-ink transition-colors hover:border-navy hover:bg-navy hover:text-white">
                  {a.name} <span className="rounded-full bg-sand px-2 py-0.5 text-caption text-slate tabular-nums">{a.rentCount + a.buyCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </ContentPage>
  );
}
