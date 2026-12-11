import type { Metadata } from 'next';
import { FaqList } from '@/components/site/content/faq-list';
import { LeadForm } from '@/components/site/content/lead-form';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { areaIndex } from '@/modules/site/content-queries';
import { submitOwnerListing } from '@/modules/site/content-actions';
import { faqJsonLd } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

export const metadata: Metadata = {
  title: 'Sell or rent out your property in Andheri West',
  description: 'Owners in Andheri West and nearby: share your flat or office details and Pranjal Properties will call you to plan the sale or rental.',
  alternates: { canonical: siteUrl('/sell-or-rent-your-property') },
};

const FAQS = [
  { q: 'What happens after I submit?', a: 'A member of our team calls you to understand the property, the price or rent you expect and your timelines, and to arrange a visit to see it.' },
  { q: 'Do I pay anything to list?', a: 'There is no charge to share your property with us. Brokerage terms are agreed with you in writing before we start marketing it.' },
  { q: 'Which areas do you cover?', a: 'Our focus is Andheri West, including Lokhandwala, Oshiwara, Versova, Four Bungalows and Veera Desai Road, and nearby areas.' },
];

const field = 'h-11 w-full rounded-lg border border-line bg-white px-3 text-ink outline-none focus:ring-2 focus:ring-brand-600';
const lbl = 'text-ui-sm font-medium text-ink';

export default async function OwnerPage() {
  const areas = await areaIndex();
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Sell or rent your property', path: '/sell-or-rent-your-property' }]}
      eyebrow="For owners"
      title="Sell or rent out your property"
      intro={<p>Tell us about your flat or office. We will call you to plan the price, the photos and the right buyers or tenants.</p>}
      jsonLd={[
        { '@context': 'https://schema.org', '@type': 'Service', name: 'Property sale and rental for owners', provider: { '@type': 'RealEstateAgent', name: 'Pranjal Properties', url: siteUrl('/') }, areaServed: 'Andheri West, Mumbai' },
        faqJsonLd(FAQS),
      ]}
    >
      <Section id="form" title="Your property">
        <LeadForm action={submitOwnerListing} kind="owner_listing" submitLabel="Submit property" messageLabel="Anything else" hideMessage testId="owner-form">
          <fieldset className="space-y-2">
            <legend className={lbl}>I want to</legend>
            <div className="flex gap-3">
              <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                <input type="radio" name="purpose" value="let_out" defaultChecked className="accent-brand-600" /> Rent it out
              </label>
              <label className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-line px-4 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50">
                <input type="radio" name="purpose" value="sell" className="accent-brand-600" /> Sell it
              </label>
            </div>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="o-type" className={lbl}>Property type</label>
              <select id="o-type" name="propertyType" className={field} defaultValue="Flat">
                {['Flat', 'Bungalow or villa', 'Office', 'Shop', 'Other'].map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-bhk" className={lbl}>BHK</label>
              <select id="o-bhk" name="bhk" className={field} defaultValue="">
                <option value="">Not applicable</option>
                {['1 RK', '1', '1.5', '2', '2.5', '3', '4', '5+'].map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-loc" className={lbl}>Locality</label>
              <select id="o-loc" name="locality" className={field} defaultValue="">
                <option value="">Choose</option>
                {areas.map((a) => <option key={a.slug} value={a.name}>{a.name}</option>)}
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-bld" className={lbl}>Building or society</label>
              <input id="o-bld" name="building" className={field} maxLength={120} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-carpet" className={lbl}>Carpet area (sq ft)</label>
              <input id="o-carpet" name="carpet" inputMode="numeric" className={field} maxLength={12} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-exp" className={lbl}>Expected price or monthly rent (₹)</label>
              <input id="o-exp" name="expected" inputMode="numeric" className={field} maxLength={40} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="o-from" className={lbl}>Available from</label>
              <input id="o-from" name="availableFrom" type="date" className={field} />
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2">
              <label htmlFor="o-notes" className={lbl}>Notes (furnishing, parking, floor)</label>
              <textarea id="o-notes" name="notes" rows={3} maxLength={800} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-ink outline-none focus:ring-2 focus:ring-brand-600" />
            </div>
          </div>
        </LeadForm>
      </Section>
      <Section id="faqs" title="Questions owners ask"><FaqList faqs={FAQS} /></Section>
    </ContentPage>
  );
}
