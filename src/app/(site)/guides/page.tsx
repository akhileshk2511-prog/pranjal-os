import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { itemListJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';
import { GUIDES } from './data';

export const metadata: Metadata = {
  title: 'Property guides for Mumbai buyers, tenants and owners',
  description: 'Plain-language guides on renting, buying and selling property in Mumbai: deposits, stamp duty, documents and more.',
  alternates: { canonical: siteUrl('/guides') },
};

const UPCOMING = ['Leave and licence explained', 'MahaRERA explained', 'Token amount safety', 'Buying from abroad as an NRI'];

export default function GuidesIndex() {
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Guides', path: '/guides' }]}
      eyebrow="Guides"
      title="Property guides"
      intro={<p>Plain-language guides for buyers, tenants and owners in Mumbai. General information, not legal advice.</p>}
      jsonLd={[itemListJsonLd(GUIDES.map((g) => ({ href: `/guides/${g.slug}`, name: g.title })), 'Guides')]}
    >
      <ul className="grid gap-4 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="block h-full rounded-2xl border border-line p-5 hover:border-brand-600">
              <span className="text-caption font-semibold uppercase tracking-wide text-brand-700">{g.audience}</span>
              <span className="mt-1 block font-display text-h4 font-bold text-ink">{g.title}</span>
              <span className="mt-1 block text-ui-sm text-slate">{g.summary}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link href="/calculators/documents" className="block h-full rounded-2xl border border-line p-5 hover:border-brand-600">
            <span className="text-caption font-semibold uppercase tracking-wide text-brand-700">Buyers</span>
            <span className="mt-1 block font-display text-h4 font-bold text-ink">Documents checklist</span>
            <span className="mt-1 block text-ui-sm text-slate">The papers to check before you buy a resale flat.</span>
          </Link>
        </li>
      </ul>
      <h2 className="mt-10 font-display text-h4 font-bold text-ink">Coming soon</h2>
      <ul className="mt-2 list-disc pl-5 text-slate">{UPCOMING.map((u) => <li key={u}>{u}</li>)}</ul>
    </ContentPage>
  );
}
