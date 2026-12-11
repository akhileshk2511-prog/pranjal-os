import type { Metadata } from 'next';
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
      title="Property calculators"
      intro="Quick estimates for buying or renting in Mumbai. They help you plan; they are not financial or legal advice."
      jsonLd={[itemListJsonLd(CALCULATORS.map((c) => ({ href: `/calculators/${c.slug}`, name: c.title })), 'Property calculators')]}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CALCULATORS.map((c) => (
          <li key={c.slug}>
            <Link href={`/calculators/${c.slug}`} className="block h-full rounded-2xl border border-line p-5 transition-shadow hover:shadow-md">
              <h2 className="font-display text-h4 font-bold text-ink">{c.title}</h2>
              <p className="mt-2 text-slate">{c.blurb}</p>
            </Link>
          </li>
        ))}
      </ul>
    </ContentPage>
  );
}
