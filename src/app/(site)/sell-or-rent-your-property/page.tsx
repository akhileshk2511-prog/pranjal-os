import type { Metadata } from 'next';
import type * as React from 'react';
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

const field = 'h-12 w-full rounded-xl border border-sand-line bg-white px-4 text-ink outline-none transition-shadow hover:border-neutral-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15';
const lbl = 'text-ui-sm font-semibold text-ink';

/** Only what Pranjal and this site actually do (from the copy and FAQs on this page). */
const BENEFITS = [
  { title: 'No charge to share it', body: 'Sharing your property with us is free. Brokerage terms are agreed with you in writing before marketing starts.', icon: 'M7 5h10M7 9h10M7 5h3a4 4 0 0 1 0 8H7l7 6' },
  { title: 'A call to plan it with you', body: 'We call you to understand the property, the price or rent you expect and your timelines, and arrange a visit.', icon: 'M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z' },
  { title: 'Listed the way buyers search', body: 'Listings on this site show photos, carpet area, the full price or rent and the deposit, with a WhatsApp button on every one.', icon: 'M4 6h16M4 12h16M4 18h10' },
];

const STEPS = ['Share the basics below', 'We call you back', 'We visit and plan the price', 'Your listing goes live'];

export default async function OwnerPage() {
  const areas = await areaIndex();
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Sell or rent your property', path: '/sell-or-rent-your-property' }]}
      eyebrow="For owners"
      title="Sell or rent out your property"
      intro={<p>Tell us about your flat or office. We will call you to plan the price, the photos and the right buyers or tenants.</p>}
      image={{ src: '/stock/interior-lounge.webp', position: '50% 55%' }}
      wide
      heroExtra={
        <div className="flex flex-wrap gap-3">
          <a href="#form" className="press inline-flex min-h-12 items-center gap-2 rounded-full bg-crimson-600 px-6 text-ui font-bold text-white hover:bg-crimson-700">
            Share your property
            <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
          </a>
          <a href="#faqs" className="press inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 text-ui font-semibold text-white hover:bg-white/10">Questions owners ask</a>
        </div>
      }
      jsonLd={[
        { '@context': 'https://schema.org', '@type': 'Service', name: 'Property sale and rental for owners', provider: { '@type': 'RealEstateAgent', name: 'Pranjal Properties', url: siteUrl('/') }, areaServed: 'Andheri West, Mumbai' },
        faqJsonLd(FAQS),
      ]}
    >
      <ul className="relative z-10 -mt-24 grid gap-4 sm:-mt-28 md:grid-cols-3">
        {BENEFITS.map((b, i) => (
          <li key={b.title} className="reveal-scale lift relative rounded-3xl bg-white p-6 shadow-[0_24px_60px_-28px_rgb(1_27_48/0.35)] ring-1 ring-sand-line sm:p-7" style={{ '--d': i } as React.CSSProperties}>
            <span className="flex size-12 items-center justify-center rounded-2xl bg-sand text-crimson-600">
              <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={b.icon} /></svg>
            </span>
            <h2 className="mt-5 font-display text-h3 font-bold text-ink">{b.title}</h2>
            <p className="mt-2 text-slate">{b.body}</p>
          </li>
        ))}
      </ul>

      <div className="mt-16 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-14">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow text-crimson-600">How it works</p>
          <h2 className="mt-3 font-display text-section font-bold tracking-display text-ink text-balance">Four steps from here to live</h2>
          <ol className="mt-8 flex flex-col gap-3">
            {STEPS.map((st, i) => (
              <li key={st} className="step-light flex items-center gap-4 rounded-2xl bg-ivory p-4 ring-1 ring-sand-line">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-display text-ui font-bold text-white tabular-nums">{i + 1}</span>
                <span className="font-display font-semibold text-ink">{st}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="reveal rounded-[2rem] bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.35)] ring-1 ring-sand-line sm:p-10">
      <Section id="form" title="Your property" eyebrow="Takes two minutes">
        <LeadForm action={submitOwnerListing} kind="owner_listing" submitLabel="Submit property" messageLabel="Anything else" hideMessage testId="owner-form">
          <fieldset className="space-y-2">
            <legend className={lbl}>I want to</legend>
            <div className="flex gap-3">
              <label className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border border-sand-line px-5 font-semibold text-ink transition-colors has-[:checked]:border-navy has-[:checked]:bg-navy has-[:checked]:text-white has-[:focus-visible]:shadow-focus sm:flex-none">
                <input type="radio" name="purpose" value="let_out" defaultChecked className="sr-only" /> Rent it out
              </label>
              <label className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border border-sand-line px-5 font-semibold text-ink transition-colors has-[:checked]:border-navy has-[:checked]:bg-navy has-[:checked]:text-white has-[:focus-visible]:shadow-focus sm:flex-none">
                <input type="radio" name="purpose" value="sell" className="sr-only" /> Sell it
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
              <textarea id="o-notes" name="notes" rows={3} maxLength={800} className="w-full rounded-xl border border-sand-line bg-white px-4 py-3 text-ink outline-none transition-shadow hover:border-neutral-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15" />
            </div>
          </div>
        </LeadForm>
      </Section>
        </div>
      </div>
      <div className="mx-auto mt-20 max-w-3xl">
        <Section id="faqs" title="Questions owners ask" eyebrow="FAQ"><FaqList faqs={FAQS} /></Section>
      </div>
    </ContentPage>
  );
}
