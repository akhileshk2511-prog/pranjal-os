import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import type { SiteOrg } from '@/modules/site/org';
import { WhatsAppIcon } from './listing-card';

export const SITE_NAV = [
  { href: '/buy', label: 'Buy' },
  { href: '/rent', label: 'Rent' },
  { href: '/commercial', label: 'Commercial' },
  { href: '/new-projects', label: 'New projects' },
  { href: '/areas', label: 'Areas' },
  { href: '/sell-or-rent-your-property', label: 'Sell or rent' },
  { href: '/about', label: 'About' },
] as const;

export function waHref(number: string, text = 'Hi Pranjal Properties, I would like to know more.'): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Public header. Server component; the mobile menu is a native <details> disclosure (no JS). */
export function SiteHeader({ org, nav = SITE_NAV }: { org: SiteOrg; nav?: readonly { href: string; label: string }[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0 rounded-sm focus-visible:shadow-focus focus-visible:outline-none" aria-label="Pranjal Properties home">
          <Logo height={34} />
        </Link>
        <nav aria-label="Main" className="ml-4 hidden lg:block">
          <ul className="flex items-center gap-1">
            {nav.map((n) => (
              <li key={n.href}>
                <Link href={n.href} className="rounded-md px-3 py-2 text-ui font-medium text-ink hover:bg-neutral-50 hover:text-primary focus-visible:shadow-focus focus-visible:outline-none">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {org.phone ? (
            <a href={`tel:${org.phone}`} className="hidden min-h-11 items-center rounded-md px-3 text-ui font-semibold text-ink hover:bg-neutral-50 sm:inline-flex">
              Call us
            </a>
          ) : null}
          <a
            href={org.whatsapp ? waHref(org.whatsapp) : '/contact'}
            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-ui font-semibold text-white hover:bg-primary-hover focus-visible:shadow-focus focus-visible:outline-none"
            {...(org.whatsapp ? { rel: 'nofollow' } : {})}
          >
            {org.whatsapp ? <><WhatsAppIcon /> WhatsApp us</> : 'Contact us'}
          </a>
          <details className="relative lg:hidden">
            <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-md border border-line text-ink [&::-webkit-details-marker]:hidden" aria-label="Menu">
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </summary>
            <nav aria-label="Mobile" className="absolute right-0 top-12 w-60 rounded-lg border border-line bg-white p-2 shadow-lg">
              <ul>
                {nav.map((n) => (
                  <li key={n.href}>
                    <Link href={n.href} className="flex min-h-11 items-center rounded-md px-3 text-ui font-medium text-ink hover:bg-neutral-50">
                      {n.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/contact" className="flex min-h-11 items-center rounded-md px-3 text-ui font-medium text-ink hover:bg-neutral-50">Contact</Link>
                </li>
              </ul>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
