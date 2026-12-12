import Image from 'next/image';
import Link from 'next/link';
import { formatArea, formatBhk, formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CardListing } from '@/modules/site/types';
import { whatsappListingPath } from '@/modules/site/urls';
import { PriceTag } from './price-tag';

const FURNISHING: Record<string, string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi-furnished', fully_furnished: 'Furnished',
  bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};
const STATUS: Record<string, string> = { on_hold: 'On hold', under_offer: 'Under offer' };
const TYPE_LABEL: Record<string, string> = {
  office: 'Office', shop: 'Shop', showroom: 'Showroom', warehouse: 'Warehouse', land: 'Plot', building: 'Building',
  villa: 'Villa', row_house: 'Row house', penthouse: 'Penthouse', studio: 'Studio', pg_coliving: 'PG',
};

function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'crimson' | 'navy' | 'green' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-semibold backdrop-blur',
        tone === 'crimson' && 'bg-crimson-600 text-white',
        tone === 'navy' && 'bg-navy text-white',
        tone === 'green' && 'bg-white/90 text-success-text',
        tone === 'neutral' && 'bg-white/90 text-ink',
      )}
    >
      {children}
    </span>
  );
}

function Fact({ icon, children }: { icon: 'bed' | 'area' | 'sofa' | 'type'; children: React.ReactNode }) {
  const paths = {
    bed: 'M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 15h18M7 10V7h4v3',
    area: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    sofa: 'M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3v-4ZM6 17v2M18 17v2',
    type: 'M4 20V8l8-4 8 4v12M9 20v-6h6v6',
  } as const;
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg viewBox="0 0 24 24" aria-hidden className="size-4 text-slate" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={paths[icon]} />
      </svg>
      {children}
    </span>
  );
}

export interface ListingCardProps {
  listing: CardListing;
  /** Preload the photo (first cards above the fold only). */
  preload?: boolean;
  /** Override the WhatsApp href (defaults to the logged click-through S2 provides). */
  whatsappHref?: string;
  className?: string;
}

/** Public listing card. Server component: zero client JS. Hover zooms the photo and lifts the card (CSS only). */
export function ListingCard({ listing: l, preload = false, whatsappHref, className }: ListingCardProps) {
  const place = [l.buildingName, l.localityName].filter(Boolean).join(', ');
  return (
    <article
      className={cn('lift group relative flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-sand-line', className)}
      data-testid="listing-card"
      data-code={l.code}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-sand">
        {l.image ? (
          <Image
            src={l.image.src}
            alt={l.image.alt}
            fill
            sizes="(min-width: 1280px) 400px, (min-width: 640px) 50vw, 100vw"
            quality={60}
            preload={preload}
            fetchPriority={preload ? 'high' : undefined}
            loading={preload ? 'eager' : 'lazy'}
            // Blur only for above-the-fold cards: it is inlined twice (HTML + RSC payload) per card.
            placeholder={preload && l.image.blur ? 'blur' : 'empty'}
            blurDataURL={preload ? (l.image.blur ?? undefined) : undefined}
            className="object-cover transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-ui-sm text-slate">Photos coming soon</div>
        )}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent opacity-80 transition-opacity duration-300 group-hover:opacity-100" />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {l.exclusive && <Badge tone="crimson">Exclusive</Badge>}
          {l.isNew && <Badge tone="navy">New</Badge>}
          {l.priceReducedPaise && <Badge tone="crimson">Reduced by {formatINRCompact(l.priceReducedPaise)}</Badge>}
          {STATUS[l.status] && <Badge>{STATUS[l.status]}</Badge>}
        </div>
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {l.verified && (
            <Badge tone="green">
              <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
              Verified
            </Badge>
          )}
          {l.hasVideo && <Badge>Video</Badge>}
          {l.hasFloorPlan && <Badge>Floor plan</Badge>}
        </div>
        {l.photoCount > 1 && (
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-caption font-semibold text-white tabular-nums backdrop-blur">
            <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="12" cy="12" r="3" /></svg>
            {l.photoCount}
          </span>
        )}
        {l.image && !l.image.isActualPhoto && (
          <span className="absolute right-3 top-3 rounded-full bg-black/55 px-2 py-1 text-caption text-white">Artist&apos;s impression</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <PriceTag listing={l} />
          <a
            href={whatsappHref ?? whatsappListingPath(l.code)}
            className="press relative z-10 inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#25D366]/12 text-success-text transition-colors hover:bg-[#25D366] hover:text-white focus-visible:shadow-focus focus-visible:outline-none"
            rel="nofollow"
            aria-label={`WhatsApp about ${l.code}`}
          >
            <WhatsAppIcon className="size-5" />
          </a>
        </div>
        <h3 className="line-clamp-2 font-display text-body font-semibold leading-snug text-ink">
          <Link href={l.href} className="after:absolute after:inset-0 after:z-0 focus-visible:outline-none" prefetch={false}>
            {l.title}
          </Link>
        </h3>
        <p className="line-clamp-1 flex items-center gap-1 text-ui-sm text-slate">
          <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          {place}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-sand-line pt-3 text-ui-sm text-ink tabular-nums">
          {l.bhk ? <Fact icon="bed">{formatBhk(l.bhk)}</Fact> : TYPE_LABEL[l.propertyType] ? <Fact icon="type">{TYPE_LABEL[l.propertyType]}</Fact> : null}
          {l.carpetSqft ? <Fact icon="area">{formatArea(l.carpetSqft, 'carpet')}</Fact> : null}
          {l.furnishing && FURNISHING[l.furnishing] ? <Fact icon="sofa">{FURNISHING[l.furnishing]}</Fact> : null}
          <span className="ml-auto text-caption text-slate">{l.code}</span>
        </div>
      </div>
    </article>
  );
}

export function WhatsAppIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
    </svg>
  );
}

export function ListingGrid({ listings, preloadFirst = 0, cols = 3 }: { listings: CardListing[]; preloadFirst?: number; cols?: 3 | 4 }) {
  return (
    <ul className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3', cols === 4 && 'xl:grid-cols-4')} role="list">
      {listings.map((l, i) => (
        <li key={l.id} className="reveal flex" style={{ '--d': i % 4 } as React.CSSProperties}>
          <ListingCard listing={l} preload={i < preloadFirst} className="w-full" />
        </li>
      ))}
    </ul>
  );
}

/** Horizontal, swipeable rail of cards (scroll snap, no JS). Used on the home page. */
export function ListingRail({ listings, label }: { listings: CardListing[]; label: string }) {
  return (
    <ul
      className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto scroll-smooth px-4 pb-6 sm:-mx-6 sm:px-6"
      role="list"
      aria-label={label}
      tabIndex={0}
    >
      {listings.map((l, i) => (
        <li key={l.id} className="reveal-scale flex w-[82%] shrink-0 snap-start sm:w-[46%] lg:w-[31%] xl:w-[23.5%]" style={{ '--d': i } as React.CSSProperties}>
          <ListingCard listing={l} className="w-full" />
        </li>
      ))}
    </ul>
  );
}
