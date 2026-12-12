import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import type { SiteOrg } from '@/modules/site/org';

const AREA_LINKS = [
  ['lokhandwala', 'Lokhandwala'], ['oshiwara', 'Oshiwara'], ['versova', 'Versova'], ['four-bungalows', 'Four Bungalows'],
  ['seven-bungalows', 'Seven Bungalows'], ['veera-desai-road', 'Veera Desai Road'], ['yari-road', 'Yari Road'], ['juhu', 'Juhu'],
] as const;

export const DEFAULT_FOOTER: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: 'Find a home',
    links: [
      { href: '/rent', label: 'Flats for rent' },
      { href: '/buy', label: 'Flats for sale' },
      { href: '/commercial', label: 'Commercial property' },
      { href: '/new-projects', label: 'New projects' },
      { href: '/calculators', label: 'Calculators' },
    ],
  },
  {
    title: 'Areas',
    links: AREA_LINKS.map(([slug, name]) => ({ href: `/areas/${slug}`, label: name })),
  },
  {
    title: 'Pranjal Properties',
    links: [
      { href: '/about', label: 'About us' },
      { href: '/team', label: 'Our team' },
      { href: '/reviews', label: 'Reviews' },
      { href: '/sell-or-rent-your-property', label: 'List your property' },
      { href: '/contact', label: 'Contact' },
      { href: '/careers', label: 'Careers' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/privacy', label: 'Privacy policy' },
      { href: '/legal/terms', label: 'Terms of use' },
      { href: '/legal/dpdp-notice', label: 'Data protection notice' },
      { href: '/legal/cookie-policy', label: 'Cookie policy' },
      { href: '/legal/fair-housing', label: 'Fair housing' },
    ],
  },
];

/** columns: from the CMS menu editor (M12); the built-in links when nobody has edited the footer. */
export function SiteFooter({ org, columns = DEFAULT_FOOTER }: { org: SiteOrg; columns?: { title: string; links: { href: string; label: string }[] }[] }) {
  return (
    <footer className="mt-16 border-t border-line bg-canvas-alt">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.3fr_repeat(4,1fr)]">
        <div className="flex flex-col gap-3">
          <Logo height={36} />
          {org.address && <address className="not-italic text-ui-sm text-slate">{org.address}</address>}
          {org.maharera && (
            <p className="text-ui-sm text-ink">
              MahaRERA registered agent: {org.maharera.holder}, <span className="tabular-nums">{org.maharera.number}</span>
            </p>
          )}
          <a className="text-ui-sm font-semibold text-primary underline-offset-4 hover:underline" href="https://maharera.maharashtra.gov.in" rel="noopener nofollow" target="_blank">
            Verify on MahaRERA
          </a>
        </div>
        {columns.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="mb-3 font-display text-ui font-bold text-ink">{c.title}</h2>
            <ul className="flex flex-col gap-1">
              {c.links.map((l, i) => (
                <li key={`${l.href}-${i}`}>
                  <Link href={l.href} prefetch={false} className="inline-flex min-h-8 items-center text-ui-sm text-slate hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-7xl px-4 py-4 text-caption text-slate sm:px-6">
          © {org.name}. Listings shown are for information; prices, availability and details are subject to confirmation.
        </p>
      </div>
    </footer>
  );
}
