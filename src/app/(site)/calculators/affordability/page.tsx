import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content/page-shell';
import { FaqList } from '@/components/site/content/faq-list';
import { AffordabilityCalculator } from '@/components/site/content/calculators';
import { faqJsonLd } from '@/modules/site/seo';
import { RelatedCalculators } from '../related';
import { siteUrl } from '@/modules/site/urls';
import { FAQS } from './faqs';

export const metadata: Metadata = {
  title: 'Home affordability calculator',
  description: 'See a price range you could consider based on income, EMIs and savings.',
  alternates: { canonical: siteUrl('/calculators/affordability') },
};

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'Home affordability calculator', path: '/calculators/affordability' }];
  return (
    <ContentPage crumbs={crumbs} title="Home affordability calculator" intro="A quick check using common bank lending limits. Your bank decides the final loan." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <AffordabilityCalculator />
      
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="mt-10">
          <h2 id="faq-h" className="font-display text-h3 font-bold text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="affordability" />
    </ContentPage>
  );
}
