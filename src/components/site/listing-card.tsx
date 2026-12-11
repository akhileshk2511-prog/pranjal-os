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

function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'neutral' | 'crimson' | 'blue' | 'green' }) {
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-caption font-semibold shadow-xs',
        tone === 'crimson' && 'bg-crimson-600 text-white',
        tone === 'blue' && 'bg-primary text-white',
        tone === 'green' && 'bg-white text-success-text',
        tone === 'neutral' && 'bg-white/95 text-ink',
      )}
    >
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

/** Public listing card. Server component: zero client JS. */
export function ListingCard({ listing: l, preload = false, whatsappHref, className }: ListingCardProps) {
  const facts = [
    l.bhk ? formatBhk(l.bhk) : TYPE_LABEL[l.propertyType],
    l.carpetSqft ? formatArea(l.carpetSqft, 'carpet') : null,
    l.furnishing ? FURNISHING[l.furnishing] : null,
  ].filter(Boolean) as string[];
  const place = [l.buildingName, l.localityName].filter(Boolean).join(', ');
  return (
    <article
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-lg border border-line bg-white shadow-xs transition-shadow duration-150 hover:shadow-md focus-within:shadow-md',
        className,
      )}
      data-testid="listing-card"
      data-code={l.code}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-neutral-100">
        {l.image ? (
          <Image
            src={l.image.src}
            alt={l.image.alt}
            fill
            sizes="(min-width: 1280px) 384px, (min-width: 640px) 50vw, 100vw"
            quality={60}
            preload={preload}
            fetchPriority={preload ? 'high' : undefined}
            loading={preload ? 'eager' : 'lazy'}
            // Blur only for above-the-fold cards: it is inlined twice (HTML + RSC payload) per card.
            placeholder={preload && l.image.blur ? 'blur' : 'empty'}
            blurDataURL={preload ? (l.image.blur ?? undefined) : undefined}
            className="object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-ui-sm text-slate">Photos coming soon</div>
        )}
        <div className="absolute left-2 top-2 flex flex-wrap gap-1">
          {l.exclusive && <Badge tone="crimson">Exclusive</Badge>}
          {l.isNew && <Badge tone="blue">New</Badge>}
          {l.priceReducedPaise && <Badge tone="crimson">Reduced by {formatINRCompact(l.priceReducedPaise)}</Badge>}
          {STATUS[l.status] && <Badge>{STATUS[l.status]}</Badge>}
        </div>
        <div className="absolute bottom-2 left-2 flex flex-wrap gap-1">
          {l.verified && <Badge tone="green">Verified</Badge>}
          {l.photoCount > 1 && <Badge>{l.photoCount} photos</Badge>}
          {l.hasFloorPlan && <Badge>Floor plan</Badge>}
          {l.hasVideo && <Badge>Video</Badge>}
        </div>
        {l.image && !l.image.isActualPhoto && (
          <span className="absolute bottom-2 right-2 rounded-sm bg-black/60 px-1.5 py-0.5 text-caption text-white">Artist&apos;s impression</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <PriceTag listing={l} />
        <h3 className="line-clamp-2 font-display text-body font-semibold text-ink">
          <Link href={l.href} className="after:absolute after:inset-0 focus-visible:outline-none" prefetch={false}>
            {l.title}
          </Link>
        </h3>
        <p className="line-clamp-1 text-ui-sm text-slate">{place}</p>
        {facts.length > 0 && <p className="text-ui-sm text-ink tabular-nums">{facts.join(' · ')}</p>}
        <div className="relative z-10 mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="text-caption text-slate">{l.code}</span>
          <a
            href={whatsappHref ?? whatsappListingPath(l.code)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line px-3 text-ui-sm font-semibold text-success-text hover:bg-neutral-50 focus-visible:shadow-focus focus-visible:outline-none"
            rel="nofollow"
            aria-label={`WhatsApp about ${l.code}`}
          >
            <WhatsAppIcon /> WhatsApp
          </a>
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

export function ListingGrid({ listings, preloadFirst = 0 }: { listings: CardListing[]; preloadFirst?: number }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="list">
      {listings.map((l, i) => (
        <li key={l.id} className="flex">
          <ListingCard listing={l} preload={i < preloadFirst} className="w-full" />
        </li>
      ))}
    </ul>
  );
}
