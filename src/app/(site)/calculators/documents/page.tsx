import type { Metadata } from 'next';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { siteUrl } from '@/modules/site/urls';
import { RelatedCalculators } from '../related';

export const metadata: Metadata = {
  title: 'Property document checklist for Mumbai',
  description: 'Documents to keep ready when you buy, sell, rent or let out a home in Mumbai.',
  alternates: { canonical: siteUrl('/calculators/documents') },
};

const LISTS: { id: string; title: string; items: string[] }[] = [
  { id: 'buying', title: 'Buying a resale home', items: [
    'Copy of the title chain: previous sale agreements and index II',
    'Occupancy certificate (OC) and commencement certificate (CC) of the building',
    'Society share certificate and no objection certificate (NOC) for the sale',
    'Latest maintenance bill and property tax receipt',
    'Your PAN, Aadhaar and address proof; loan sanction letter if you are taking a loan',
  ] },
  { id: 'new', title: 'Buying in a new project', items: [
    'MahaRERA registration number of the project (verify on the MahaRERA website)',
    'Allotment letter, cost sheet and payment plan in writing',
    'Agreement for sale draft before you pay beyond the booking amount',
    'Your KYC: PAN, Aadhaar, photographs, address proof',
  ] },
  { id: 'renting', title: 'Renting a home', items: [
    'Registered leave and licence agreement with rent, deposit, lock-in, notice and escalation',
    'Police verification for tenants',
    'Receipt for the deposit and every rent payment',
    'Move-in inventory list with photos, signed by both sides',
    'KYC for tenant and landlord',
  ] },
  { id: 'letting', title: 'Letting out your home', items: [
    'Proof of ownership and society NOC if the society requires it',
    'Tenant KYC and police verification',
    'Registered leave and licence agreement',
    'Move-in and move-out checklists with photos, so the deposit refund is clear',
  ] },
];

export default function Page() {
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Calculators', path: '/calculators' }, { name: 'Document checklist', path: '/calculators/documents' }];
  return (
    <ContentPage crumbs={crumbs} eyebrow="Checklist" title="Property document checklist" intro="A practical list to keep ready. Requirements vary by society, bank and transaction, so check with your lawyer.">
      {LISTS.map((l) => (
        <Section key={l.id} id={l.id} title={l.title}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {l.items.map((i) => (
              <li key={i} className="flex gap-3 rounded-2xl bg-ivory p-4 text-ui ring-1 ring-sand-line">
                <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 size-5 shrink-0 text-success-text" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                <span>{i}</span>
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <RelatedCalculators current="documents" />
    </ContentPage>
  );
}
