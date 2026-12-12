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

export function PhoneIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
    </svg>
  );
}

/**
 * Public header. Server component. It turns solid with a soft shadow as you scroll (CSS scroll timeline),
 * with a reading progress bar along its bottom edge. The mobile menu is a native <details> sheet (no JS).
 */
export function SiteHeader({ org, nav = SITE_NAV }: { org: SiteOrg; nav?: readonly { href: string; label: string }[] }) {
  return (
    <header className="header-scroll sticky top-0 z-40 bg-white/80 backdrop-blur-md supports-[backdrop-filter]:bg-white/70">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:h-[72px] sm:px-6">
        <Link href="/" className="shrink-0 rounded-sm transition-opacity hover:opacity-80 focus-visible:shadow-focus focus-visible:outline-none" aria-label="Pranjal Properties home">
          <Logo height={34} priority />
        </Link>
        <nav aria-label="Main" className="ml-6 hidden lg:block">
          <ul className="flex items-center gap-1">
            {nav.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  className="group relative inline-flex min-h-11 items-center px-3 text-ui font-medium text-ink/80 transition-colors hover:text-ink focus-visible:shadow-focus focus-visible:outline-none"
                >
                  {n.label}
                  <span aria-hidden className="absolute inset-x-3 bottom-2 h-px origin-left scale-x-0 bg-crimson-600 transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {org.phone ? (
            <a href={`tel:${org.phone}`} className="hidden min-h-11 items-center gap-2 rounded-full px-4 text-ui font-semibold text-ink transition-colors hover:bg-sand sm:inline-flex">
              <PhoneIcon /> Call
            </a>
          ) : null}
          <a
            href={org.whatsapp ? waHref(org.whatsapp) : '/contact'}
            className="press hidden min-h-11 items-center gap-2 rounded-full bg-navy px-5 text-ui font-semibold text-white transition-colors hover:bg-navy-800 focus-visible:shadow-focus focus-visible:outline-none sm:inline-flex"
            {...(org.whatsapp ? { rel: 'nofollow' } : {})}
          >
            {org.whatsapp ? <><WhatsAppIcon /> WhatsApp us</> : 'Contact us'}
          </a>
          <details className="group/menu relative lg:hidden">
            <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full border border-sand-line bg-white text-ink [&::-webkit-details-marker]:hidden" aria-label="Menu">
              <svg viewBox="0 0 24 24" className="size-5 transition-transform duration-300 group-open/menu:rotate-90" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 8h16M4 16h16" className="group-open/menu:hidden" />
                <path d="M6 6l12 12M18 6 6 18" className="hidden group-open/menu:block" />
              </svg>
            </summary>
            <nav aria-label="Mobile" className="fixed inset-x-3 top-[72px] origin-top rounded-2xl border border-sand-line bg-white p-2 shadow-lg [animation:scale-in_220ms_var(--ease-out)_both]">
              <ul className="grid grid-cols-2 gap-1">
                {nav.map((n) => (
                  <li key={n.href}>
                    <Link href={n.href} className="flex min-h-12 items-center rounded-xl px-4 text-ui font-semibold text-ink hover:bg-ivory">
                      {n.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/contact" className="flex min-h-12 items-center rounded-xl px-4 text-ui font-semibold text-ink hover:bg-ivory">Contact</Link>
                </li>
              </ul>
            </nav>
          </details>
        </div>
      </div>
      <div aria-hidden className="h-px bg-sand-line/70">
        <div className="scroll-progress h-0.5 -translate-y-px bg-gradient-to-r from-brand-600 via-crimson-600 to-brass" />
      </div>
    </header>
  );
}
