import type { Metadata } from 'next';
import { ContentPage } from '@/components/site/content/page-shell';
import { FaqList } from '@/components/site/content/faq-list';
import { AreaConverter } from '@/components/site/content/calculators';
import { faqJsonLd } from '@/modules/site/seo';
import { RelatedCalculators } from '../related';
import { siteUrl } from '@/modules/site/urls';
import { FAQS } from './faqs';

export const metadata: Metadata = {
  title: 'Carpet, built-up and super built-up area converter',
  description: 'Convert between carpet, built-up and super built-up area in square feet and square metres.',
  alternates: { canonical: siteUrl('/calculators/area-converter') },
};

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'Carpet, built-up and super built-up area converter', path: '/calculators/area-converter' }];
  return (
    <ContentPage crumbs={crumbs} eyebrow="Calculator" title="Carpet, built-up and super built-up area converter" intro="Mumbai listings quote different area types. Compare homes on RERA carpet area." jsonLd={FAQS.length ? [faqJsonLd(FAQS)] : []}>
      <AreaConverter />
      
      {FAQS.length ? (
        <section aria-labelledby="faq-h" className="reveal mt-16">
          <p className="eyebrow text-crimson-600">FAQ</p>
          <h2 id="faq-h" className="mt-3 font-display text-section font-bold tracking-display text-ink">Questions people ask</h2>
          <div className="mt-4"><FaqList faqs={FAQS} /></div>
        </section>
      ) : null}
      <RelatedCalculators current="area-converter" />
    </ContentPage>
  );
}
