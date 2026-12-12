import Link from 'next/link';
import type { SiteOrg } from '@/modules/site/org';
import { WhatsAppIcon } from './listing-card';
import { PhoneIcon, waHref } from './site-header';

/**
 * Mobile "scroll to action" dock: slides up once the visitor scrolls past the first screen (CSS scroll
 * timeline, no JS). Hidden on pages that carry their own contact bar (listing detail).
 */
export function ActionDock({ org }: { org: SiteOrg }) {
  return (
    <nav
      aria-label="Quick actions"
      className="site-dock dock fixed inset-x-3 bottom-3 z-30 flex items-center gap-2 rounded-full border border-white/10 bg-navy/95 p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur md:hidden [body:has([data-listing-bar])_&]:hidden"
    >
      <Link href="/rent" className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full text-ui font-semibold text-white/90">
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></svg>
        Search
      </Link>
      {org.phone ? (
        <a href={`tel:${org.phone}`} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full text-ui font-semibold text-white/90">
          <PhoneIcon /> Call
        </a>
      ) : null}
      <a
        href={org.whatsapp ? waHref(org.whatsapp) : '/contact'}
        rel="nofollow"
        className="wa-pulse flex min-h-11 flex-[1.4] items-center justify-center gap-2 rounded-full bg-[#25D366] text-ui font-bold text-navy"
      >
        <WhatsAppIcon /> WhatsApp
      </a>
    </nav>
  );
}
