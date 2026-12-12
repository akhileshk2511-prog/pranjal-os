import { formatINRCompact, formatPerSqft, formatRent } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CardListing } from '@/modules/site/types';

const QUALIFIER: Record<string, string> = {
  negotiable: 'Negotiable',
  all_inclusive: 'All inclusive',
  plus_taxes: '+ taxes',
  starting_from: 'Starting from',
  fixed: 'Fixed',
  on_request: 'On request',
};

export function isRentalType(t: string): boolean {
  return t === 'rent' || t === 'lease';
}

type PriceInput = Pick<CardListing, 'listingType' | 'pricePaise' | 'rentPaiseMonthly' | 'depositPaise' | 'pricePerSqftPaise' | 'displayPriceRule' | 'priceQualifier'>;

/** Main price string: "₹85K/month", "₹2.4 Cr" or "Price on request". */
export function priceLabel(l: PriceInput): string {
  if (l.displayPriceRule === 'on_request') return 'Price on request';
  if (isRentalType(l.listingType)) return l.rentPaiseMonthly ? formatRent(l.rentPaiseMonthly) : 'Rent on request';
  if (!l.pricePaise) return 'Price on request';
  return `${l.priceQualifier === 'starting_from' ? 'From ' : ''}${formatINRCompact(l.pricePaise)}`;
}

/** Price with its secondary line (deposit for rentals, ₹/sq ft for sales). Tabular numerals. */
export function PriceTag({ listing, size = 'md', className }: { listing: PriceInput; size?: 'md' | 'lg'; className?: string }) {
  const rental = isRentalType(listing.listingType);
  const hidden = listing.displayPriceRule === 'on_request';
  const secondary = hidden
    ? null
    : rental
      ? listing.depositPaise
        ? `Deposit ${formatINRCompact(listing.depositPaise)}`
        : null
      : listing.pricePerSqftPaise
        ? formatPerSqft(listing.pricePerSqftPaise)
        : null;
  const qualifier = !hidden && listing.priceQualifier && listing.priceQualifier !== 'starting_from' ? QUALIFIER[listing.priceQualifier] : null;
  return (
    <div className={cn('tabular-nums', className)}>
      <p className={cn('font-display font-bold tracking-tight text-crimson-600', size === 'lg' ? 'text-h1' : 'text-h3')}>{priceLabel(listing)}</p>
      {(secondary || qualifier) && (
        <p className="text-ui-sm text-slate">
          {secondary}
          {secondary && qualifier ? ' · ' : ''}
          {qualifier}
        </p>
      )}
    </div>
  );
}
