import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LeadForm } from '@/components/site/content/lead-form';
import { Breadcrumbs } from '@/components/site/breadcrumbs';
import { DraftNote } from '@/components/site/content/page-shell';
import { JsonLd } from '@/components/site/json-ld';
import { ListingGrid } from '@/components/site/listing-card';
import { formatDate, formatINRCompact } from '@/lib/format';
import { projectPage, projectSlugs } from '@/modules/site/content-queries';
import { submitEnquiry } from '@/modules/site/enquiry-actions';
import { breadcrumbJsonLd, type JsonLdObject } from '@/modules/site/seo';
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

  const crumbs = [{ name: 'Home', path: '/' }, { name: 'New projects', path: '/new-projects' }, { name: p.name, path: `/projects/${p.slug}` }];
  const heroImage = p.units.find((u) => u.image)?.image ?? null;

  return (
    <>
      <JsonLd data={[breadcrumbJsonLd(crumbs), ld]} />
      {/* Hero: navy band with the project's first unit photo, or a representative stock image. */}
      <section className="relative isolate overflow-hidden bg-navy text-white">
        <div aria-hidden className="absolute inset-0 -z-10">
          <div className="parallax absolute inset-0">
            <Image
              src={heroImage?.src ?? '/stock/exterior-tower.webp'}
              alt=""
              fill
              priority
              quality={60}
              sizes="100vw"
              className="object-cover opacity-45"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/40" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-navy to-transparent" />
        </div>
        <div className="mx-auto max-w-7xl px-4 pt-8 pb-14 sm:px-6 lg:pt-10 lg:pb-20">
          <div className="[&_a]:text-white/70 [&_a:hover]:text-white [&_nav]:text-white/70 [&_[aria-current]]:text-white">
            <Breadcrumbs crumbs={crumbs} />
          </div>
          <div className="mt-10 max-w-3xl">
            <p className="enter eyebrow text-brass">New project{p.localityName ? ` in ${p.localityName}` : ''}</p>
            <h1 className="enter mt-4 font-display text-[clamp(2.25rem,1.4rem+3.6vw,4rem)] font-extrabold leading-[1.04] tracking-[-0.025em] text-balance" style={{ '--d': 1 } as React.CSSProperties}>
              {p.name}
            </h1>
            <p className="enter mt-5 max-w-2xl text-body-lg text-white/75" style={{ '--d': 2 } as React.CSSProperties}>
              {p.description ?? 'Project details are being added.'}
            </p>
            <div className="enter mt-8 flex flex-wrap gap-3" style={{ '--d': 3 } as React.CSSProperties}>
              <a href="#brochure" className="press inline-flex min-h-12 items-center rounded-full bg-crimson-600 px-6 text-ui font-bold text-white transition-colors hover:bg-crimson-700">
                Get the brochure
              </a>
              <a href="#configurations" className="press inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 text-ui font-semibold text-white transition-colors hover:bg-white/10">
                See configurations
              </a>
            </div>
          </div>
          {!heroImage || !heroImage.isActualPhoto ? <p className="mt-6 text-caption text-white/50">Representative image</p> : null}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <dl className="enter relative z-10 -mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-3xl bg-sand-line shadow-[0_24px_60px_-24px_rgb(1_27_48/0.3)] ring-1 ring-sand-line md:grid-cols-3 lg:grid-cols-6" data-testid="project-facts" style={{ '--d': 4 } as React.CSSProperties}>
          {decision.map(([k, v]) => (
            <div key={k} className="bg-white p-4 sm:p-5">
              <dt className="eyebrow text-[0.6875rem] text-slate">{k}</dt>
              <dd className={`mt-2 font-display font-bold tabular-nums [overflow-wrap:anywhere] ${k === 'Price' ? 'text-h4 text-crimson-600' : 'text-body text-ink'}`}>{v}</dd>
            </div>
          ))}
        </dl>

        <nav aria-label="Project sections" className="no-scrollbar sticky top-[72px] z-20 -mx-4 mt-8 overflow-x-auto bg-white/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
          <ul className="flex w-max gap-1 rounded-full bg-ivory p-1 ring-1 ring-sand-line">
            {nav.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} className="inline-flex min-h-10 items-center rounded-full px-4 text-ui-sm font-semibold text-slate transition-colors hover:bg-white hover:text-ink hover:shadow-sm">
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mx-auto max-w-5xl space-y-4 py-10">
          <Block id="overview" eyebrow="The project" title="Overview">
            <p className="text-body-lg leading-relaxed text-ink/85">{p.description ?? 'Overview to be added from the developer brochure.'}</p>
            {p.highlights.length ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {p.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5 rounded-2xl bg-ivory p-3 ring-1 ring-sand-line">
                    <span aria-hidden className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-crimson-600 text-white">
                      <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                    </span>
                    {h}
                  </li>
                ))}
              </ul>
            ) : null}
            {p.address ? <p className="text-ui-sm text-slate">Site address: {p.address}</p> : null}
            {p.lat != null && p.lng != null ? (
              <a className="inline-flex min-h-11 items-center gap-2 text-ui-sm font-semibold text-primary hover:underline" href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`} target="_blank" rel="noopener">Open the site on the map</a>
            ) : null}
          </Block>

          <Block id="configurations" eyebrow="Homes" title="Configurations" note="As shared by the developer. Carpet areas per RERA definition.">
            {p.configurations.length ? (
              <div className="overflow-x-auto rounded-2xl ring-1 ring-sand-line">
                <table className="w-full text-left text-ui">
                  <caption className="sr-only">Configurations at {p.name}</caption>
                  <thead>
                    <tr className="bg-ivory text-caption uppercase tracking-[0.12em] text-slate">
                      <th scope="col" className="px-5 py-3 font-bold">Type</th>
                      <th scope="col" className="px-5 py-3 font-bold">Carpet area</th>
                      <th scope="col" className="px-5 py-3 text-right font-bold">Price from</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-line bg-white">
                    {p.configurations.map((c) => (
                      <tr key={c.bhk} className="transition-colors hover:bg-ivory">
                        <th scope="row" className="px-5 py-4 font-display font-semibold text-ink">{c.bhk} BHK</th>
                        <td className="px-5 py-4 tabular-nums text-ink">{c.carpetMin === c.carpetMax ? c.carpetMin : `${c.carpetMin} to ${c.carpetMax}`} sq ft</td>
                        <td className="px-5 py-4 text-right font-display font-bold tabular-nums text-crimson-600">{c.priceFromPaise ? formatINRCompact(c.priceFromPaise) : 'On request'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="text-slate">[Configurations to confirm with the developer]</p>}
          </Block>

          <Block id="units" eyebrow="Availability" title="Unit availability" note="Live unit inventory arrives with the new projects module. Until then, ask us for the current availability." wide>
            {p.units.length ? <ListingGrid listings={p.units} /> : <p className="text-slate">[Unit-wise availability placeholder]</p>}
          </Block>

          <section id="rera" aria-labelledby="rera-h" className="reveal-clip scroll-mt-40 rounded-3xl bg-navy p-6 text-white sm:p-10">
            <p className="eyebrow text-brass">Check before you pay</p>
            <h2 id="rera-h" className="mt-3 font-display text-h1 font-bold tracking-[-0.02em]">MahaRERA registration</h2>
            <p className="mt-4 text-body-lg">
              {p.reraNumbers.length ? <>Registration number{p.reraNumbers.length > 1 ? 's' : ''}: <strong className="tabular-nums">{p.reraNumbers.join(', ')}</strong>.</> : <>Registration number [to confirm].</>}
            </p>
            <p className="mt-3 max-w-3xl text-ui text-white/70">
              Last checked by our team: {p.reraCheckedAt ? formatDate(p.reraCheckedAt) : '[date of check to be recorded]'}. Always confirm the registration, approved plans and completion date yourself on the MahaRERA portal before you pay a token.
            </p>
            <a href="https://maharera.maharashtra.gov.in/" target="_blank" rel="noopener" className="press mt-6 inline-flex min-h-12 items-center rounded-full bg-white px-6 font-semibold text-navy transition-colors hover:bg-sand">Verify on MahaRERA</a>
          </section>

          {p.amenities.length ? (
            <Block id="amenities" eyebrow="Living here" title="Amenities">
              <ul className="flex flex-wrap gap-2">{p.amenities.map((a) => <li key={a} className="inline-flex min-h-10 items-center rounded-full bg-white px-4 text-ui-sm font-medium ring-1 ring-sand-line">{a}</li>)}</ul>
            </Block>
          ) : null}

          <Block id="brochure" eyebrow="Next step" title="Get the brochure and price sheet">
            <p className="text-slate">We will share the developer brochure, floor plans and current price sheet on WhatsApp or email.</p>
            <div className="max-w-2xl rounded-3xl bg-white p-5 shadow-[0_24px_60px_-24px_rgb(1_27_48/0.25)] ring-1 ring-sand-line sm:p-7">
              <LeadForm action={submitEnquiry} intent="buy" submitLabel="Send me the brochure" messageLabel="Anything specific?" messageDefault={`Please send the brochure and price sheet for ${p.name}.`} testId="brochure-form" />
            </div>
            <DraftNote>Images and brochure content will be added once the developer shares approved material.</DraftNote>
          </Block>

          <p className="pt-2 text-ui-sm text-slate"><Link href="/calculators/emi" className="font-semibold text-primary hover:underline">Work out your EMI</Link> or <Link href="/calculators/stamp-duty" className="font-semibold text-primary hover:underline">stamp duty</Link> for this project.</p>
        </div>
      </div>
    </>
  );
}

function Block({ id, eyebrow, title, note, children, wide }: { id: string; eyebrow: string; title: string; note?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`reveal scroll-mt-40 border-t border-sand-line py-10 first:border-t-0 first:pt-0 ${wide ? 'lg:-mx-24' : ''}`}>
      <p className="eyebrow text-crimson-600">{eyebrow}</p>
      <h2 id={`${id}-h`} className="mt-3 font-display text-h1 font-bold tracking-[-0.02em] text-ink">{title}</h2>
      {note ? <p className="mt-2 text-ui-sm text-slate">{note}</p> : null}
      <div className="mt-6 space-y-4 text-body text-ink">{children}</div>
    </section>
  );
}
