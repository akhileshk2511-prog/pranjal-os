import type { Metadata } from 'next';
import type * as React from 'react';
import { WhatsAppIcon } from '@/components/site/listing-card';
import { PhoneIcon, waHref } from '@/components/site/site-header';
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
  const wa = f.whatsapp ? waHref(f.whatsapp) : null;
  const cards = [
    wa ? { key: 'wa', eyebrow: 'Fastest', title: 'WhatsApp us', body: 'Send your requirement and we reply on WhatsApp.', href: wa, cta: 'Open WhatsApp', external: true, tone: 'green' as const } : null,
    { key: 'call', eyebrow: 'Talk now', title: 'Call us', body: f.phone ? formatPhone(f.phone) : '[Single public number pending confirmation from Pranjal]', href: f.phone ? `tel:${f.phone}` : null, cta: 'Call', external: false, tone: 'navy' as const },
    { key: 'visit', eyebrow: 'Walk in', title: 'Visit the office', body: f.address ?? '[Office address to confirm]', href: mapHref, cta: 'Open in maps', external: true, tone: 'sand' as const },
  ].filter((c): c is NonNullable<typeof c> => c !== null);
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact' }]}
      eyebrow="Contact"
      title="Talk to us"
      intro={<p>Tell us what you are looking for. A member of the team will call you back.</p>}
      image={{ src: '/stock/mumbai-seaface.webp', position: '50% 50%' }}
      wide
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'ContactPage', name: 'Contact Pranjal Properties', url: siteUrl('/contact') }]}
    >
      <ul className={`relative z-10 -mt-24 grid gap-4 sm:-mt-28 ${cards.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        {cards.map((c, i) => (
          <li key={c.key} className="reveal-scale flex" style={{ '--d': i } as React.CSSProperties}>
            <div className={`lift flex w-full flex-col rounded-3xl p-6 shadow-[0_24px_60px_-28px_rgb(1_27_48/0.35)] sm:p-7 ${c.tone === 'navy' ? 'bg-navy text-white' : c.tone === 'green' ? 'bg-[#E9FBF0] text-ink ring-1 ring-[#25D366]/30' : 'bg-white text-ink ring-1 ring-sand-line'}`}>
              <p className={`eyebrow ${c.tone === 'navy' ? 'text-brass' : 'text-crimson-600'}`}>{c.eyebrow}</p>
              <h2 className="mt-3 font-display text-h2 font-bold">{c.title}</h2>
              {c.key === 'visit' ? (
                <address className="mt-2 not-italic text-slate">{c.body}</address>
              ) : (
                <p className={`mt-2 ${c.tone === 'navy' ? 'text-white/75' : 'text-slate'} ${c.key === 'call' && f.phone ? 'font-display text-h3 font-semibold text-white tabular-nums' : ''}`}>{c.body}</p>
              )}
              {c.href ? (
                <div className="mt-auto pt-6"><a
                  href={c.href}
                  {...(c.external ? { target: '_blank', rel: c.key === 'wa' ? 'nofollow noopener' : 'noopener' } : {})}
                  className={`press inline-flex min-h-12 items-center gap-2 rounded-full px-5 text-ui font-bold ${c.tone === 'navy' ? 'bg-white text-navy' : c.tone === 'green' ? 'bg-[#25D366] text-navy' : 'bg-navy text-white'}`}
                >
                  {c.key === 'wa' ? <WhatsAppIcon className="size-5" /> : c.key === 'call' ? <PhoneIcon /> : null}
                  {c.cta}
                </a></div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-16 grid gap-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-14">
        <div className="reveal rounded-[2rem] bg-white p-6 shadow-[0_30px_80px_-40px_rgb(1_27_48/0.35)] ring-1 ring-sand-line sm:p-10">
          <Section id="form" title="Send your requirement" eyebrow="Write to us">
            <LeadForm action={submitEnquiry} kind="enquiry" submitLabel="Send" messageLabel="What are you looking for?" testId="contact-form" />
          </Section>
        </div>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-28 lg:self-start">
          {f.email ? (
            <div className="rounded-3xl bg-ivory p-6 ring-1 ring-sand-line">
              <p className="eyebrow text-slate">Email</p>
              <a className="mt-2 block break-all font-display text-h4 font-semibold text-primary hover:underline" href={`mailto:${f.email}`}>{f.email}</a>
            </div>
          ) : null}
          {f.maharera ? (
            <div className="rounded-3xl bg-sand p-6">
              <p className="eyebrow text-slate">MahaRERA registered agent</p>
              <p className="mt-2 text-ink">{f.maharera.holder}</p>
              <p className="font-display text-h3 font-bold text-ink tabular-nums">{f.maharera.number}</p>
            </div>
          ) : null}
        </aside>
      </div>
    </ContentPage>
  );
}
