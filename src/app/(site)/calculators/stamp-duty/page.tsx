import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content/page-shell';
import { FaqList } from '@/components/site/content/faq-list';
import { StampDutyCalculator } from '@/components/site/content/calculators';
import { faqJsonLd } from '@/modules/site/seo';
import { RateSources, RelatedCalculators } from '../related';
import { siteUrl } from '@/modules/site/urls';
import { FAQS } from './faqs';

export const metadata: Metadata = {
  title: 'Mumbai stamp duty and registration calculator',
  description: 'Estimate stamp duty, metro cess and registration fee for a home in Mumbai, including the women buyer concession.',
  alternates: { canonical: siteUrl('/calculators/stamp-duty') },
};

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'Mumbai stamp duty and registration calculator', path: '/calculators/stamp-duty' }];
  return (
    <ContentPage crumbs={crumbs} eyebrow="Calculator" title="Mumbai stamp duty and registration calculator" intro="Estimate what to budget on top of the agreement value when you buy a home in Mumbai." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <StampDutyCalculator />
      <RateSources />
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="reveal mt-16">
          <p className="eyebrow text-crimson-600">FAQ</p>
          <h2 id="faq-h" className="mt-3 font-display text-section font-bold tracking-display text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="stamp-duty" />
    </ContentPage>
  );
}
