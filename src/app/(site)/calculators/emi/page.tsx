import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content/page-shell';
import { FaqList } from '@/components/site/content/faq-list';
import { EmiCalculator } from '@/components/site/content/calculators';
import { faqJsonLd } from '@/modules/site/seo';
import { RelatedCalculators } from '../related';
import { siteUrl } from '@/modules/site/urls';
import { FAQS } from './faqs';

export const metadata: Metadata = {
  title: 'EMI calculator for home loans',
  description: 'Work out your monthly home loan EMI, total interest and yearly balance. Estimates only.',
  alternates: { canonical: siteUrl('/calculators/emi') },
};

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'EMI calculator for home loans', path: '/calculators/emi' }];
  return (
    <ContentPage crumbs={crumbs} eyebrow="Calculator" title="EMI calculator for home loans" intro="Enter the loan amount, rate and tenure to see your EMI. Banks set the final rate and terms." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <EmiCalculator />
      
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="reveal mt-16">
          <p className="eyebrow text-crimson-600">FAQ</p>
          <h2 id="faq-h" className="mt-3 font-display text-section font-bold tracking-display text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="emi" />
    </ContentPage>
  );
}
