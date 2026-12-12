import type { Metadata } from 'next';
import type * as React from 'react';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { itemListJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';
import { CALCULATORS } from './data';

export const metadata: Metadata = {
  title: 'Property calculators for Mumbai buyers and tenants',
  description: 'Free EMI, Mumbai stamp duty, rent vs buy, affordability and carpet area calculators, plus a document checklist.',
  alternates: { canonical: siteUrl('/calculators') },
};

export default function CalculatorsPage() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }];
  return (
    <ContentPage
      crumbs={crumbs}
      eyebrow="Plan your budget"
      title="Property calculators"
      image={{ src: '/stock/interior-kitchen.webp', position: '50% 50%' }}
      wide
      intro="Quick estimates for buying or renting in Mumbai. They help you plan; they are not financial or legal advice."
      jsonLd={[itemListJsonLd(CALCULATORS.map((c) => ({ href: `/calculators/${c.slug}`, name: c.title })), 'Property calculators')]}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CALCULATORS.map((c, i) => (
          <li key={c.slug} className="reveal-scale flex" style={{ '--d': i % 3 } as React.CSSProperties}>
            <Link href={`/calculators/${c.slug}`} className="lift group flex w-full flex-col rounded-3xl bg-white p-6 ring-1 ring-sand-line sm:p-7">
              <span aria-hidden className="font-display text-display font-extrabold text-sand transition-colors duration-500 group-hover:text-crimson-600/80 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
              <h2 className="mt-2 font-display text-h2 font-bold text-ink">{c.title}</h2>
              <p className="mt-2 text-slate">{c.blurb}</p>
              <span className="mt-auto inline-flex items-center gap-2 pt-6 text-ui font-semibold text-ink">
                Open
                <span className="flex size-9 items-center justify-center rounded-full bg-sand transition-all duration-300 group-hover:translate-x-1 group-hover:bg-navy group-hover:text-white">
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </ContentPage>
  );
}
