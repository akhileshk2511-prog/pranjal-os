import type { Metadata } from 'next';
import { LeadForm } from '@/components/site/content/lead-form';
import { ContentPage, Section } from '@/components/site/content/page-shell';
import { formatPhone } from '@/lib/format';
import { siteFacts } from '@/modules/site/content-queries';
import { submitEnquiry } from '@/modules/site/enquiry-actions';
import { siteUrl } from '@/modules/site/urls';

export const metadata: Metadata = {
  title: 'Contact Pranjal Properties, Veera Desai Road, Andheri West',
  description: 'Visit or contact Pranjal Properties at Evershine Park, Veera Desai Road, Andheri West, Mumbai 400053. Send us your requirement.',
  alternates: { canonical: siteUrl('/contact') },
};

export default async function ContactPage() {
  const f = await siteFacts();
  const mapHref = f.lat != null && f.lng != null
    ? `https://www.openstreetmap.org/?mlat=${f.lat}&mlon=${f.lng}#map=17/${f.lat}/${f.lng}`
    : `https://www.openstreetmap.org/search?query=${encodeURIComponent(f.address ?? 'Veera Desai Road, Andheri West, Mumbai')}`;
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact' }]}
      eyebrow="Contact"
      title="Talk to us"
      intro={<p>Tell us what you are looking for. A member of the team will call you back.</p>}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact Pranjal Properties', url: siteUrl('/contact') }]}
      aside={
        <div className="space-y-4 rounded-2xl border border-line p-5 text-ui-sm">
          <div>
            <p className="font-semibold text-ink">Office</p>
            <address className="not-italic text-slate">{f.address ?? '[Office address to confirm]'}</address>
            <a href={mapHref} target="_blank" rel="noopener" className="mt-1 inline-block font-semibold text-brand-600 underline">Open in maps</a>
          </div>
          <div>
            <p className="font-semibold text-ink">Phone</p>
            {f.phone ? <a className="text-brand-600 underline" href={`tel:${f.phone}`}>{formatPhone(f.phone)}</a> : <p className="text-slate">[Single public number pending confirmation from Pranjal]</p>}
          </div>
          {f.email ? <div><p className="font-semibold text-ink">Email</p><a className="text-brand-600 underline" href={`mailto:${f.email}`}>{f.email}</a></div> : null}
          {f.maharera ? <p className="text-slate">MahaRERA registered agent: {f.maharera.holder}, {f.maharera.number}</p> : null}
        </div>
      }
    >
      <Section id="form" title="Send your requirement">
        <LeadForm action={submitEnquiry} kind="enquiry" submitLabel="Send" messageLabel="What are you looking for?" testId="contact-form" />
      </Section>
    </ContentPage>
  );
}
