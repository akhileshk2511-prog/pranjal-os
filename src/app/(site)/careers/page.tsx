import type { Metadata } from 'next';
import Link from 'next/link';
import { siteUrl } from '@/modules/site/urls';
import { ContentPage, Section } from '@/components/site/content/page-shell';

export const metadata: Metadata = {
  title: 'Careers at Pranjal Properties',
  description: 'Work with Pranjal Properties in Andheri West. Openings for property consultants and tele-callers are posted here.',
  alternates: { canonical: siteUrl('/careers') },
};

export default function CareersPage() {
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Careers', path: '/careers' }]}
      eyebrow="Careers"
      title="Work with us"
      intro={<p>We are a small team in Andheri West. When we have openings, they are listed here.</p>}
    >
      <Section id="openings" title="Current openings">
        <p className="text-slate">No openings are listed right now.</p>
      </Section>
      <Section id="apply" title="Want to be considered for future roles?">
        <p>Send us a short note with your experience through the <Link className="text-brand-600 underline" href="/contact">contact form</Link>.</p>
      </Section>
    </ContentPage>
  );
}
