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
    <ContentPage crumbs={crumbs} title="Rent or buy calculator" intro="Change the assumptions to match your situation. Small changes in growth and returns can flip the answer." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <RentVsBuyCalculator />
      
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="mt-10">
          <h2 id="faq-h" className="font-display text-h3 font-bold text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="rent-vs-buy" />
    </ContentPage>
  );
}
