// Small presentational pieces shared by listing screens (server and client safe).
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { formatArea, formatBhk, formatINR, formatINRCompact, formatPerSqft } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  isRental, LISTING_TYPE_LABEL, PROPERTY_TYPE_LABEL, STATUS_LABEL, STATUS_TONE, type ListingStatus, type ListingType,
  type PropertyType,
} from '../constants';

export function StatusBadge({ status, className }: { status: ListingStatus; className?: string }) {
  return (
    <Badge variant={STATUS_TONE[status]} className={className} data-status={status}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

export function TypeBadge({ type }: { type: ListingType }) {
  return <Badge variant={isRental(type) ? 'info' : 'brand'}>{LISTING_TYPE_LABEL[type]}</Badge>;
}

/** Headline price: rent per month for rentals, compact price for sale. Crimson accent per design system. */
export function PriceTag({
  type, pricePaise, rentPaise, size = 'md', className,
}: { type: ListingType; pricePaise: number | null; rentPaise: number | null; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const rental = isRental(type);
  const amount = rental ? rentPaise : pricePaise;
  const cls = cn('font-display font-bold tabular-nums text-crimson-600', size === 'lg' ? 'text-h2' : size === 'sm' ? 'text-ui' : 'text-h4', className);
  if (!amount) return <span className={cn(cls, 'text-fg-muted font-semibold')}>Price on request</span>;
  return (
    <span className={cls} title={formatINR(amount)}>
      {formatINRCompact(amount)}
      {rental ? <span className="text-ui-sm font-medium text-fg-muted">/month</span> : null}
    </span>
  );
}

export function AreaTag({ sqft, basis = 'carpet' }: { sqft: number | null; basis?: 'carpet' | 'built-up' | 'super built-up' }) {
  if (!sqft) return null;
  return <span className="tabular-nums">{formatArea(sqft, basis)}</span>;
}

export function PerSqft({ paise }: { paise: number | null }) {
  if (!paise) return null;
  return <span className="text-caption text-fg-muted tabular-nums">{formatPerSqft(paise)}</span>;
}

export function configLabel(propertyType: PropertyType, bhk: number | null): string {
  if (bhk && ['apartment', 'villa', 'row_house', 'penthouse'].includes(propertyType)) return `${formatBhk(bhk)} ${PROPERTY_TYPE_LABEL[propertyType]}`;
  return PROPERTY_TYPE_LABEL[propertyType];
}

export function Thumb({ url, blur, alt, className }: { url: string | null; blur?: string | null; alt: string; className?: string }) {
  if (!url) {
    return (
      <div className={cn('flex items-center justify-center rounded-sm bg-neutral-100 text-caption text-fg-muted dark:bg-surface-raised', className)} aria-label="No photo yet">
        No photo
      </div>
    );
  }
  return (
    // Admin thumbnails come from our own variants endpoint; next/image adds nothing here and costs a server hop.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={cn('rounded-sm object-cover bg-neutral-100', className)}
      style={blur ? { backgroundImage: `url(${blur})`, backgroundSize: 'cover' } : undefined}
    />
  );
}
