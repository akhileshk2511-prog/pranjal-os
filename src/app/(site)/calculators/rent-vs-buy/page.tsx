import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content/page-shell';
import { FaqList } from '@/components/site/content/faq-list';
import { RentVsBuyCalculator } from '@/components/site/content/calculators';
import { faqJsonLd } from '@/modules/site/seo';
import { RelatedCalculators } from '../related';
import { siteUrl } from '@/modules/site/urls';
import { FAQS } from './faqs';

export const metadata: Metadata = {
  title: 'Rent or buy calculator',
  description: 'Compare renting and investing with buying a home in Mumbai over the years you plan to stay.',
  alternates: { canonical: siteUrl('/calculators/rent-vs-buy') },
};

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'Rent or buy calculator', path: '/calculators/rent-vs-buy' }];
  return (
    <ContentPage crumbs={crumbs} eyebrow="Calculator" title="Rent or buy calculator" intro="Change the assumptions to match your situation. Small changes in growth and returns can flip the answer." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <RentVsBuyCalculator />
      
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="reveal mt-16">
          <p className="eyebrow text-crimson-600">FAQ</p>
          <h2 id="faq-h" className="mt-3 font-display text-section font-bold tracking-display text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="rent-vs-buy" />
    </ContentPage>
  );
}
