// Outbound listing formatters. Feed-capable portals get a structured row; every portal gets
// "copy for portal" text that an agent can paste into the portal's post-a-property form.
import { PORTAL_SPECS } from './specs';
import type { PortalKey } from './types';

export interface ExportableListing {
  code: string;
  title: string;
  listingType: string; // rent, resale, commercial_lease, new_project, pre_leased, redevelopment
  propertyType: string;
  bhk: number | null;
  carpetSqft: number | null;
  builtUpSqft: number | null;
  pricePaise: number | null;
  rentPaise: number | null;
  depositPaise: number | null;
  maintenancePaise: number | null;
  furnishing: string | null;
  floor: number | null;
  totalFloors: number | null;
  facing: string | null;
  parking: string | null;
  buildingName: string | null;
  microMarketName: string | null;
  availableFrom: string | null;
  description: string | null;
  amenities: string[];
  reraNumber: string | null;
  url: string | null;
}

const rupees = (paise: number | null): string => (paise == null ? '' : String(Math.round(paise / 100)));

function inr(paise: number | null): string {
  if (paise == null) return '';
  return '₹' + new Intl.NumberFormat('en-IN').format(Math.round(paise / 100));
}

/** Structured row for portals that accept feeds (keys follow each portal's bulk-upload template names). */
export function feedRow(portal: PortalKey, l: ExportableListing): Record<string, string> {
  const rent = l.listingType === 'rent' || l.listingType === 'commercial_lease';
  const base = {
    ref: l.code,
    title: l.title,
    transaction: rent ? 'Rent' : 'Sale',
    property_type: l.propertyType,
    bedrooms: l.bhk == null ? '' : String(l.bhk),
    carpet_area_sqft: l.carpetSqft == null ? '' : String(l.carpetSqft),
    builtup_area_sqft: l.builtUpSqft == null ? '' : String(l.builtUpSqft),
    price: rent ? rupees(l.rentPaise) : rupees(l.pricePaise),
    deposit: rupees(l.depositPaise),
    maintenance: rupees(l.maintenancePaise),
    furnishing: l.furnishing ?? '',
    floor: l.floor == null ? '' : String(l.floor),
    total_floors: l.totalFloors == null ? '' : String(l.totalFloors),
    facing: l.facing ?? '',
    society: l.buildingName ?? '',
    locality: l.microMarketName ?? '',
    city: 'Mumbai',
    available_from: l.availableFrom ?? '',
    rera: l.reraNumber ?? '',
    description: l.description ?? '',
  };
  if (portal === '99acres') return { ...base, ResCom: l.propertyType.match(/office|shop|showroom|warehouse/) ? 'Commercial' : 'Residential' };
  return base;
}

/** Plain text block for the "Copy for portal" button. No em dashes; Indian formatting. */
export function copyForPortal(portal: PortalKey, l: ExportableListing): string {
  const spec = PORTAL_SPECS[portal];
  const rent = l.listingType === 'rent' || l.listingType === 'commercial_lease';
  const lines = [
    `${l.title}`,
    '',
    rent ? `Rent: ${inr(l.rentPaise)} per month` : `Price: ${inr(l.pricePaise)}`,
    rent && l.depositPaise ? `Deposit: ${inr(l.depositPaise)}` : '',
    l.maintenancePaise ? `Maintenance: ${inr(l.maintenancePaise)} per month` : '',
    l.carpetSqft ? `Carpet area: ${l.carpetSqft} sq ft` : '',
    l.bhk ? `Configuration: ${l.bhk} BHK ${l.propertyType}` : `Type: ${l.propertyType}`,
    l.floor != null ? `Floor: ${l.floor}${l.totalFloors ? ` of ${l.totalFloors}` : ''}` : '',
    l.furnishing ? `Furnishing: ${l.furnishing.replace(/_/g, ' ')}` : '',
    l.facing ? `Facing: ${l.facing}` : '',
    l.parking ? `Parking: ${l.parking}` : '',
    l.buildingName ? `Society: ${l.buildingName}` : '',
    l.microMarketName ? `Locality: ${l.microMarketName}, Andheri West, Mumbai` : '',
    l.availableFrom ? `Available from: ${l.availableFrom}` : '',
    l.reraNumber ? `MahaRERA: ${l.reraNumber}` : '',
    l.amenities.length ? `Amenities: ${l.amenities.join(', ')}` : '',
    '',
    l.description ?? '',
    '',
    `Ref: ${l.code}${l.url ? ` | ${l.url}` : ''}`,
    `Prepared for ${spec.name}`,
  ];
  return lines.filter((x, i, a) => x !== '' || (a[i - 1] ?? '') !== '').join('\n').trim();
}
