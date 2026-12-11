// Pure builders for the listing detail page: fact grid, price lines, auto FAQ, nearby distances.
// Empty fields are dropped, never shown as blank headings.
import { emiAmount } from '@/lib/calculators/emi';
import { formatArea, formatBhk, formatDate, formatFloor, formatINR, formatINRCompact, formatPerSqft, formatRent } from '@/lib/format';
import type { PublicListing } from './types';

export interface Fact {
  label: string;
  value: string;
}

const TYPE_LABEL: Record<string, string> = {
  apartment: 'Flat', villa: 'Villa', row_house: 'Row house', penthouse: 'Penthouse', studio: 'Studio', pg_coliving: 'PG or co-living',
  office: 'Office', shop: 'Shop', showroom: 'Showroom', warehouse: 'Warehouse', land: 'Plot', building: 'Whole building',
};
const FURNISHING: Record<string, string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi-furnished', fully_furnished: 'Fully furnished', bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};
const FACING: Record<string, string> = {
  north: 'North', south: 'South', east: 'East', west: 'West', north_east: 'North-east', north_west: 'North-west', south_east: 'South-east', south_west: 'South-west',
};
const CERT: Record<string, string> = { received: 'Received', partial: 'Part received', pending: 'Pending', not_applicable: 'Not applicable' };
const TENANT: Record<string, string> = { family: 'Families', company_lease: 'Company lease', working_professionals: 'Working professionals', students: 'Students' };
const PET: Record<string, string> = { allowed: 'Pets allowed', not_allowed: 'No pets', negotiable: 'Pets negotiable' };
export const LISTING_TYPE_LABEL: Record<string, string> = {
  rent: 'For rent', lease: 'For lease', resale: 'For sale', new_project: 'New project', pre_leased: 'Pre-leased investment', redevelopment: 'Redevelopment',
};
export const QUALIFIER: Record<string, string | null> = {
  fixed: 'Fixed', negotiable: 'Negotiable', on_request: null, all_inclusive: 'All inclusive', plus_taxes: 'Plus taxes', starting_from: 'Starting from',
};

export const typeLabel = (t: string): string => TYPE_LABEL[t] ?? 'Property';
export const furnishingLabel = (f: string | null): string | null => (f ? (FURNISHING[f] ?? null) : null);
export const isRental = (l: Pick<PublicListing, 'listingType'>): boolean => l.listingType === 'rent' || l.listingType === 'lease';

/** Mumbai "material information" grid. */
export function buildFacts(l: PublicListing): Fact[] {
  const f: Fact[] = [];
  const add = (label: string, value: string | null | undefined | false) => {
    if (value) f.push({ label, value });
  };
  add('Type', `${l.bhk && l.segment === 'residential' ? `${formatBhk(l.bhk)} ` : ''}${typeLabel(l.propertyType)}`);
  add('Carpet area', l.carpetSqft ? formatArea(l.carpetSqft) : null);
  add('Built-up area', l.builtUpSqft ? formatArea(l.builtUpSqft) : null);
  if (!l.carpetSqft && !l.builtUpSqft) add('Super built-up', l.superBuiltUpSqft ? formatArea(l.superBuiltUpSqft) : null);
  add('Floor', l.floorNumber != null ? formatFloor(l.floorNumber, l.totalFloors) : null);
  add('Bathrooms', l.bathrooms ? String(l.bathrooms) : null);
  add('Balconies', l.balconies ? String(l.balconies) : null);
  add('Facing', l.facing ? (FACING[l.facing] ?? null) : null);
  add('View', l.view);
  add('Furnishing', furnishingLabel(l.furnishing));
  const parking = [l.coveredParking ? `${l.coveredParking} covered` : '', l.openParking ? `${l.openParking} open` : ''].filter(Boolean).join(', ');
  add('Parking', parking || null);
  add('Workstations', l.workstations ? String(l.workstations) : null);
  add('Cabins', l.cabins ? String(l.cabins) : null);
  add('Power load', l.powerLoadKw ? `${l.powerLoadKw} kW` : null);
  add('Building age', l.ageYears != null ? (l.ageYears === 0 ? 'New' : `${l.ageYears} ${l.ageYears === 1 ? 'year' : 'years'}`) : null);
  add('OC', CERT[l.ocStatus] ?? null);
  if (isRental(l)) {
    add('Deposit', l.depositPaise ? formatINR(l.depositPaise) : null);
    add('Maintenance', l.maintenanceIncluded ? 'Included in rent' : l.maintenancePaiseMonthly ? `${formatINR(l.maintenancePaiseMonthly)}/month` : null);
    add('Lock-in', l.lockInMonths ? `${l.lockInMonths} months` : null);
    add('Available from', availableLabel(l.availableFrom, l.availableNow));
    add('Suits', l.preferredTenants.map((t) => TENANT[t]).filter(Boolean).join(', ') || null);
    add('Pets', l.petPolicy ? (PET[l.petPolicy] ?? null) : null);
  } else {
    add('Maintenance', l.maintenancePaiseMonthly ? `${formatINR(l.maintenancePaiseMonthly)}/month` : null);
    add('Property tax', l.propertyTaxPaiseYearly ? `${formatINR(l.propertyTaxPaiseYearly)}/year` : null);
    add('Possession', l.project?.possessionDate ? formatDate(l.project.possessionDate) : availableLabel(l.availableFrom, l.availableNow));
  }
  add('MahaRERA', l.project?.reraNumbers.length ? l.project.reraNumbers.join(', ') : null);
  return f;
}

/** `availableNow` is computed inside the cached query, so render stays deterministic. */
export function availableLabel(d: string | null, availableNow: boolean): string | null {
  if (!d) return null;
  return availableNow ? 'Immediately' : formatDate(d);
}

/** Monthly EMI for 80% loan, 20 years, 8.5%. Rupees, rounded to the nearest 100. */
export function emiFrom(pricePaise: number | null): number | null {
  if (!pricePaise) return null;
  const principal = (pricePaise / 100) * 0.8;
  return Math.round(emiAmount(principal, 8.5, 240) / 100) * 100;
}

export interface PriceView {
  main: string | null;
  qualifier: string | null;
  perSqft: string | null;
  secondary: string[];
  reducedBy: string | null;
}

export function priceView(l: PublicListing): PriceView {
  const rental = isRental(l);
  const amount = rental ? l.rentPaiseMonthly : l.pricePaise;
  const onRequest = l.displayPriceRule === 'on_request' || l.priceQualifier === 'on_request' || !amount;
  const secondary: string[] = [];
  if (rental) {
    if (l.depositPaise) secondary.push(`Deposit ${formatINRCompact(l.depositPaise)}`);
    if (l.maintenanceIncluded) secondary.push('Maintenance included');
    else if (l.maintenancePaiseMonthly) secondary.push(`Maintenance ${formatINRCompact(l.maintenancePaiseMonthly)}/month`);
  } else if (!onRequest) {
    const emi = emiFrom(amount);
    if (emi) secondary.push(`EMI from ${formatINR(emi * 100)}/month`);
  }
  const reduced = !onRequest && l.previousPricePaise && amount && l.previousPricePaise > amount ? l.previousPricePaise - amount : null;
  return {
    main: onRequest ? 'Price on request' : rental ? formatRent(amount) : formatINRCompact(amount),
    qualifier: onRequest ? null : (QUALIFIER[l.priceQualifier] ?? null),
    perSqft: !onRequest && !rental && l.pricePerSqftPaise ? formatPerSqft(l.pricePerSqftPaise) : null,
    secondary,
    reducedBy: reduced ? `Price reduced by ${formatINRCompact(reduced)}` : null,
  };
}

/** FAQ generated only from structured fields, so every answer is a fact we hold. */
export function buildFaq(l: PublicListing): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = [];
  const name = `${l.bhk && l.segment === 'residential' ? `${formatBhk(l.bhk)} ` : ''}${typeLabel(l.propertyType).toLowerCase()} in ${l.locality.name}`;
  const rental = isRental(l);
  const amount = rental ? l.rentPaiseMonthly : l.pricePaise;
  if (amount && l.displayPriceRule === 'show') {
    out.push({
      q: rental ? `What is the rent for this ${name}?` : `What is the price of this ${name}?`,
      a: rental
        ? `The rent is ${formatINR(amount)} a month${l.depositPaise ? ` with a deposit of ${formatINR(l.depositPaise)}` : ''}.${l.maintenanceIncluded ? ' Maintenance is included.' : ''}`
        : `The asking price is ${formatINR(amount)}${l.pricePerSqftPaise ? `, about ${formatPerSqft(l.pricePerSqftPaise)} on carpet area` : ''}.`,
    });
  }
  if (l.carpetSqft) out.push({ q: 'What is the carpet area?', a: `The carpet area is ${formatArea(l.carpetSqft)}${l.builtUpSqft ? ` (${formatArea(l.builtUpSqft)} built-up)` : ''}.` });
  if (l.coveredParking || l.openParking) {
    out.push({ q: 'Does it come with parking?', a: `Yes: ${[l.coveredParking ? `${l.coveredParking} covered` : '', l.openParking ? `${l.openParking} open` : ''].filter(Boolean).join(' and ')} parking.` });
  }
  const furn = furnishingLabel(l.furnishing);
  if (furn) out.push({ q: 'Is it furnished?', a: `It is ${furn.toLowerCase()}.` });
  const avail = availableLabel(l.availableFrom, l.availableNow);
  if (rental && avail) out.push({ q: 'When can I move in?', a: avail === 'Immediately' ? 'It is available immediately.' : `It is available from ${avail}.` });
  if (rental && l.petPolicy) out.push({ q: 'Are pets allowed?', a: `${PET[l.petPolicy]}.` });
  out.push({ q: 'How do I arrange a visit?', a: 'Pick a day and time on this page, or message us on WhatsApp. Our agent confirms the slot with you.' });
  return out;
}
