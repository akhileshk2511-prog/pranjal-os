import type { Metadata } from 'next';
import type * as React from 'react';
import Link from 'next/link';
import { ContentPage, DraftNote } from '@/components/site/content/page-shell';
import { siteUrl } from '@/modules/site/urls';

export const metadata: Metadata = {
  title: 'Our team: Meghna Gupta and Roshan Gupta',
  description: 'Meet the directors of Pranjal Properties, Andheri West: Meghna Gupta and Roshan Gupta.',
  alternates: { canonical: siteUrl('/team') },
};

const PEOPLE = [
  {
    name: 'Meghna Gupta',
    role: 'Director',
    initials: 'MG',
    bio: 'Over 20 years in residential and commercial property, with deals closed up to ₹50 Cr (per Pranjal).',
  },
  {
    name: 'Roshan Gupta',
    role: 'Director',
    initials: 'RG',
    bio: 'Leads builder and institutional partnerships (per Pranjal). MahaRERA registered agent, A51800000756.',
  },
];

export default function TeamPage() {
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Team', path: '/team' }]}
      eyebrow="Our team"
      title="The people you will deal with"
      intro={<p>Our directors stay personally involved in client work.</p>}
      tone="navy"
      jsonLd={PEOPLE.map((p) => ({ '@context': 'https://schema.org', '@type': 'Person', name: p.name, jobTitle: p.role, worksFor: { '@type': 'RealEstateAgent', name: 'Pranjal Properties', url: siteUrl('/') } }))}
    >
      <ul className="grid gap-6 sm:grid-cols-2">
        {PEOPLE.map((p, i) => (
          <li key={p.name} className="reveal-scale lift overflow-hidden rounded-3xl bg-white ring-1 ring-sand-line" style={{ '--d': i } as React.CSSProperties}>
            <div role="img" aria-label={`Photo placeholder for ${p.name}`} className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-navy via-navy-800 to-brand-700 font-display text-[5rem] font-extrabold text-white/90">
              <span aria-hidden className="absolute -right-12 -bottom-12 size-56 rounded-full bg-crimson-600/30 blur-2xl" />
              <span className="relative">{p.initials}</span>
            </div>
            <div className="p-6 sm:p-7">
              <p className="text-caption text-slate">Photo placeholder, approved photo pending</p>
              <h2 className="mt-3 font-display text-h2 font-bold text-ink">{p.name}</h2>
              <p className="eyebrow mt-2 text-crimson-600">{p.role}</p>
              <p className="mt-4 text-body text-ink">{p.bio}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-8"><DraftNote>Bios and photos are awaiting approval from Meghna and Roshan.</DraftNote></div>
      <p className="mt-8"><Link href="/contact" className="press inline-flex min-h-12 items-center rounded-full bg-navy px-6 text-ui font-bold text-white hover:bg-navy-800">Get in touch</Link></p>
    </ContentPage>
  );
}
