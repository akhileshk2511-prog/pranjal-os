import type { Metadata } from 'next';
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
      jsonLd={PEOPLE.map((p) => ({ '@context': 'https://schema.org', '@type': 'Person', name: p.name, jobTitle: p.role, worksFor: { '@type': 'RealEstateAgent', name: 'Pranjal Properties', url: siteUrl('/') } }))}
    >
      <ul className="grid gap-6 sm:grid-cols-2">
        {PEOPLE.map((p) => (
          <li key={p.name} className="rounded-2xl border border-line p-6">
            <div role="img" aria-label={`Photo placeholder for ${p.name}`} className="flex aspect-[4/3] w-full items-center justify-center rounded-xl bg-brand-50 font-display text-display font-extrabold text-brand-600">
              {p.initials}
            </div>
            <p className="mt-1 text-caption text-slate">Photo placeholder, approved photo pending</p>
            <h2 className="mt-3 font-display text-h3 font-bold text-ink">{p.name}</h2>
            <p className="text-ui-sm font-medium text-brand-700">{p.role}</p>
            <p className="mt-2 text-body text-ink">{p.bio}</p>
          </li>
        ))}
      </ul>
      <div className="mt-8"><DraftNote>Bios and photos are awaiting approval from Meghna and Roshan.</DraftNote></div>
      <p className="mt-6"><Link href="/contact" className="font-semibold text-brand-600 hover:underline">Get in touch</Link></p>
    </ContentPage>
  );
}
