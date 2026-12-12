import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage, Section, StatCard } from '@/components/site/content/page-shell';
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
  const facts = [
    { label: 'Established', value: String(since), hint: 'Per Pranjal' },
    { label: 'Builder and institution partners', value: '50+', hint: 'Per Pranjal' },
    { label: 'Largest single transaction', value: '₹50 Cr', hint: 'Per Pranjal' },
    { label: 'RERA violations', value: 'Zero', hint: 'Per Pranjal' },
  ];
  const process = [
    ['Understand', 'what you need, your budget and timelines.'],
    ['Shortlist', 'homes that fit, so you see fewer and better options.'],
    ['Visit', 'them with us, at times that suit you.'],
    ['Negotiate', 'the price and terms on your behalf.'],
    ['Deliver', 'the paperwork, registration and handover.'],
  ] as const;
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'About', path: '/about' }]}
      eyebrow="About us"
      title="Pranjal Properties"
      intro={<p>A property consultancy in Andheri West, Mumbai, helping families and businesses buy, sell and rent homes and offices. Understanding your need. Focused on delivery.</p>}
      image={{ src: '/stock/mumbai-sealink.webp', position: '50% 60%' }}
      wide
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About Pranjal Properties', url: siteUrl('/about') }]}
    >
      <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Facts shared by Pranjal">
        {facts.map((f, i) => (
          <li key={f.label} className="flex"><StatCard label={f.label} value={f.value} hint={f.hint} tone={i === 0 ? 'navy' : 'sand'} /></li>
        ))}
      </ul>

      <div className="mt-16 grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-16">
        <div>
          <Section id="story" title="Who we are" eyebrow="Our story">
            <p className="text-body-lg">Pranjal Properties has worked in Andheri West since {since} (per Pranjal). The firm is led by its directors, Meghna Gupta and Roshan Gupta, who stay personally involved in client work.</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {[
                `Established ${since} (per Pranjal).`,
                '50+ builder and institution partners, including Kanakia, Lodha, Sunteck, Oberoi and Kalpataru (per Pranjal).',
                'Largest single transaction ₹50 Cr (per Pranjal).',
                'Zero RERA violations (per Pranjal).',
                'CREDAI member (per Pranjal).',
              ].map((t) => (
                <li key={t} className="flex gap-3 rounded-2xl bg-ivory p-4 text-ui ring-1 ring-sand-line">
                  <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 size-5 shrink-0 text-success-text" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                  {t}
                </li>
              ))}
            </ul>
            {f.maharera ? <p className="text-ui text-slate">MahaRERA registered agent: <span className="font-semibold text-ink">{f.maharera.holder}, <span className="tabular-nums">{f.maharera.number}</span></span>.</p> : null}
          </Section>
          <Section id="services" title="What we do" eyebrow="Services">
            <ul className="grid gap-3 sm:grid-cols-3">
              {[
                { href: '/buy', label: 'Buy', body: 'resale homes and new projects.' },
                { href: '/sell-or-rent-your-property', label: 'Sell', body: 'your home with a clear plan and regular updates.' },
                { href: '/rent', label: 'Rent', body: 'homes and offices, for tenants and for owners letting out.' },
              ].map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="lift group flex h-full flex-col rounded-3xl bg-white p-5 ring-1 ring-sand-line [&]:text-ink">
                    <span className="font-display text-h3 font-bold text-ink group-hover:text-crimson-600">{x.label}</span>
                    <span className="mt-1 text-ui text-slate">{x.body}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <div className="lg:sticky lg:top-28 lg:self-start">
          <Section id="process" title="How we work" eyebrow="Process">
            <ol className="flex flex-col gap-3">
              {process.map(([k, v], i) => (
                <li key={k} className="step-light flex gap-4 rounded-2xl bg-white p-4 ring-1 ring-sand-line">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-display text-ui font-bold text-white tabular-nums">{i + 1}</span>
                  <span><strong className="font-display">{k}</strong> {v}</span>
                </li>
              ))}
            </ol>
          </Section>
          <Link href="/team" className="press mt-2 inline-flex min-h-12 items-center gap-2 rounded-full bg-navy px-6 text-ui font-bold text-white hover:bg-navy-800">
            Meet the team
            <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </Link>
        </div>
      </div>
    </ContentPage>
  );
}
