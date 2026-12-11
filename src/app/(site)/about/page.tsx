import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { siteFacts } from '@/modules/site/content-queries';
import { siteUrl } from '@/modules/site/urls';

export const metadata: Metadata = {
  title: 'About Pranjal Properties, Andheri West',
  description: 'Pranjal Properties is a property consultancy in Andheri West, Mumbai, run by directors Meghna Gupta and Roshan Gupta. Buy, sell and rent.',
  alternates: { canonical: siteUrl('/about') },
};

export default async function AboutPage() {
  const f = await siteFacts();
  const since = f.established ?? 2007;
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'About', path: '/about' }]}
      eyebrow="About us"
      title="Pranjal Properties"
      intro={<p>A property consultancy in Andheri West, Mumbai, helping families and businesses buy, sell and rent homes and offices. Understanding your need. Focused on delivery.</p>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About Pranjal Properties', url: siteUrl('/about') }]}
    >
      <Section id="story" title="Who we are">
        <p>Pranjal Properties has worked in Andheri West since {since} (per Pranjal). The firm is led by its directors, Meghna Gupta and Roshan Gupta, who stay personally involved in client work.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Established {since} (per Pranjal).</li>
          <li>50+ builder and institution partners, including Kanakia, Lodha, Sunteck, Oberoi and Kalpataru (per Pranjal).</li>
          <li>Largest single transaction ₹50 Cr (per Pranjal).</li>
          <li>Zero RERA violations (per Pranjal).</li>
          <li>CREDAI member (per Pranjal).</li>
        </ul>
        {f.maharera ? <p>MahaRERA registered agent: {f.maharera.holder}, {f.maharera.number}.</p> : null}
      </Section>
      <Section id="services" title="What we do">
        <ul className="list-disc space-y-1 pl-5">
          <li><Link className="text-brand-600 underline" href="/buy">Buy</Link> resale homes and new projects.</li>
          <li><Link className="text-brand-600 underline" href="/sell-or-rent-your-property">Sell</Link> your home with a clear plan and regular updates.</li>
          <li><Link className="text-brand-600 underline" href="/rent">Rent</Link> homes and offices, for tenants and for owners letting out.</li>
        </ul>
      </Section>
      <Section id="process" title="How we work">
        <ol className="list-decimal space-y-1 pl-5">
          <li><strong>Understand</strong> what you need, your budget and timelines.</li>
          <li><strong>Shortlist</strong> homes that fit, so you see fewer and better options.</li>
          <li><strong>Visit</strong> them with us, at times that suit you.</li>
          <li><strong>Negotiate</strong> the price and terms on your behalf.</li>
          <li><strong>Deliver</strong> the paperwork, registration and handover.</li>
        </ol>
      </Section>
      <p className="pt-2"><Link href="/team" className="font-semibold text-brand-600 hover:underline">Meet the team</Link></p>
    </ContentPage>
  );
}
