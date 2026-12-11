import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LeadForm } from '@/components/site/content/lead-form';
import { ContentPage, DraftNote, Section } from '@/components/site/content/page-shell';
import { ListingGrid } from '@/components/site/listing-card';
import { formatDate, formatINRCompact } from '@/lib/format';
import { projectPage, projectSlugs } from '@/modules/site/content-queries';
import { submitEnquiry } from '@/modules/site/enquiry-actions';
import type { JsonLdObject } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';

export async function generateStaticParams() {
  return (await projectSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata(props: PageProps<'/projects/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const p = await projectPage(slug);
  if (!p) return {};
  return {
    title: `${p.name}${p.localityName ? `, ${p.localityName}` : ''}: prices, configurations and MahaRERA`,
    description: `${p.name}${p.developerName ? ` by ${p.developerName}` : ''}: configurations, price range, possession and MahaRERA details. Request the brochure.`,
    alternates: { canonical: siteUrl(`/projects/${p.slug}`) },
  };
}

const STATUS: Record<string, string> = {
  pre_launch: 'Pre-launch', launched: 'Launched', under_construction: 'Under construction', ready: 'Ready to move', completed: 'Completed',
};

export default async function ProjectDetail(props: PageProps<'/projects/[slug]'>) {
  const { slug } = await props.params;
  const p = await projectPage(slug);
  if (!p) notFound();

  const price = p.priceFromPaise
    ? p.priceToPaise && p.priceToPaise !== p.priceFromPaise
      ? `${formatINRCompact(p.priceFromPaise)} to ${formatINRCompact(p.priceToPaise)}`
      : `From ${formatINRCompact(p.priceFromPaise)}`
    : 'Price on request';
  const configs = p.configurations.length ? p.configurations.map((c) => `${c.bhk} BHK`).join(', ') : '[to confirm]';
  const decision: [string, string][] = [
    ['Price', price],
    ['Configurations', configs],
    ['Status', STATUS[p.status] ?? p.status],
    ['Possession', p.possessionDate ? formatDate(p.possessionDate) : '[to confirm]'],
    ['Developer', p.developerName ?? '[to confirm]'],
    ['MahaRERA', p.reraNumbers.length ? p.reraNumbers.join(', ') : '[to confirm]'],
  ];
  const nav = [
    { id: 'overview', label: 'Overview' },
    { id: 'configurations', label: 'Configurations' },
    { id: 'units', label: 'Availability' },
    { id: 'rera', label: 'MahaRERA' },
    ...(p.amenities.length ? [{ id: 'amenities', label: 'Amenities' }] : []),
    { id: 'brochure', label: 'Brochure' },
  ];

  const ld: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'Residence',
    name: p.name,
    url: siteUrl(`/projects/${p.slug}`),
    ...(p.description ? { description: p.description } : {}),
    address: { '@type': 'PostalAddress', ...(p.address ? { streetAddress: p.address } : {}), addressLocality: p.localityName ?? 'Mumbai', addressRegion: 'Maharashtra', addressCountry: 'IN' },
    ...(p.lat != null && p.lng != null ? { geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng } } : {}),
  };

  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'New projects', path: '/new-projects' }, { name: p.name, path: `/projects/${p.slug}` }]}
      eyebrow={`New project${p.localityName ? ` in ${p.localityName}` : ''}`}
      title={p.name}
      intro={<p>{p.description ?? 'Project details are being added.'}</p>}
      jsonLd={[ld]}
      wide
    >
      <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-line p-5 md:grid-cols-3" data-testid="project-facts">
        {decision.map(([k, v]) => (
          <div key={k}>
            <dt className="text-ui-sm text-slate">{k}</dt>
            <dd className="font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label="Project sections" className="sticky top-16 z-10 -mx-4 mt-6 overflow-x-auto border-b border-line bg-white/95 px-4 backdrop-blur md:top-20">
        <ul className="flex gap-5 whitespace-nowrap py-3 text-ui-sm font-medium">
          {nav.map((n) => <li key={n.id}><a href={`#${n.id}`} className="text-slate hover:text-brand-600">{n.label}</a></li>)}
        </ul>
      </nav>

      <div className="mt-6">
        <Section id="overview" title="Overview">
          <p>{p.description ?? 'Overview to be added from the developer brochure.'}</p>
          {p.highlights.length ? <ul className="list-disc space-y-1 pl-5">{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul> : null}
          {p.address ? <p className="text-ui-sm text-slate">Site address: {p.address}</p> : null}
          {p.lat != null && p.lng != null ? (
            <a className="text-ui-sm text-brand-600 underline" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`} target="_blank" rel="noopener">Open the site on the map</a>
          ) : null}
        </Section>

        <Section id="configurations" title="Configurations" note="As shared by the developer. Carpet areas per RERA definition.">
          {p.configurations.length ? (
            <table className="w-full text-left text-ui-sm">
              <caption className="sr-only">Configurations at {p.name}</caption>
              <thead><tr className="border-b border-line text-slate"><th scope="col" className="py-2">Type</th><th scope="col">Carpet area</th><th scope="col">Price from</th></tr></thead>
              <tbody>
                {p.configurations.map((c) => (
                  <tr key={c.bhk} className="border-b border-line">
                    <th scope="row" className="py-2 font-medium text-ink">{c.bhk} BHK</th>
                    <td className="tabular-nums">{c.carpetMin === c.carpetMax ? c.carpetMin : `${c.carpetMin} to ${c.carpetMax}`} sq ft</td>
                    <td className="tabular-nums">{c.priceFromPaise ? formatINRCompact(c.priceFromPaise) : 'On request'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-slate">[Configurations to confirm with the developer]</p>}
        </Section>

        <Section id="units" title="Unit availability" note="Live unit inventory arrives with the new projects module. Until then, ask us for the current availability.">
          {p.units.length ? <ListingGrid listings={p.units} /> : <p className="text-slate">[Unit-wise availability placeholder]</p>}
        </Section>

        <Section id="rera" title="MahaRERA registration">
          <p>
            {p.reraNumbers.length ? <>Registration number{p.reraNumbers.length > 1 ? 's' : ''}: <strong className="tabular-nums">{p.reraNumbers.join(', ')}</strong>.</> : <>Registration number [to confirm].</>}
          </p>
          <p className="text-ui-sm text-slate">
            Last checked by our team: {p.reraCheckedAt ? formatDate(p.reraCheckedAt) : '[date of check to be recorded]'}. Always confirm the registration, approved plans and completion date yourself on the MahaRERA portal before you pay a token.
          </p>
          <a href="https://maharera.maharashtra.gov.in/" target="_blank" rel="noopener" className="inline-flex h-11 items-center rounded-xl border border-brand-600 px-4 font-semibold text-brand-700 hover:bg-brand-50">Verify on MahaRERA</a>
        </Section>

        {p.amenities.length ? (
          <Section id="amenities" title="Amenities">
            <ul className="flex flex-wrap gap-2">{p.amenities.map((a) => <li key={a} className="rounded-full border border-line px-3 py-1 text-ui-sm">{a}</li>)}</ul>
          </Section>
        ) : null}

        <Section id="brochure" title="Get the brochure and price sheet">
          <p className="text-slate">We will share the developer brochure, floor plans and current price sheet on WhatsApp or email.</p>
          <div className="max-w-2xl">
            <LeadForm action={submitEnquiry} intent="buy" submitLabel="Send me the brochure" messageLabel="Anything specific?" messageDefault={`Please send the brochure and price sheet for ${p.name}.`} testId="brochure-form" />
          </div>
          <DraftNote>Images and brochure content will be added once the developer shares approved material.</DraftNote>
        </Section>

        <p className="pt-2 text-ui-sm"><Link href="/calculators/emi" className="text-brand-600 underline">Work out your EMI</Link> or <Link href="/calculators/stamp-duty" className="text-brand-600 underline">stamp duty</Link> for this project.</p>
      </div>
    </ContentPage>
  );
}
