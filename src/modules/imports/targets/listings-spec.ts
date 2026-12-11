// Listings import: fields, aliases and row parsing (client-safe). Rows land as Draft unless a status column says otherwise.
import { z } from 'zod';
import { parseINR } from '@/lib/format';
import type { ImportSpec } from '../types';

const LISTING_TYPES: Record<string, 'rent' | 'resale' | 'lease' | 'new_project' | 'pre_leased'> = {
  rent: 'rent', rental: 'rent', forrent: 'rent', lease: 'lease', commerciallease: 'lease', leave: 'rent', leaveandlicence: 'rent',
  sale: 'resale', resale: 'resale', sell: 'resale', buy: 'resale', forsale: 'resale', outright: 'resale',
  newproject: 'new_project', new: 'new_project', underconstruction: 'new_project', project: 'new_project',
  preleased: 'pre_leased', investment: 'pre_leased',
};
const PROPERTY_TYPES: Record<string, string> = {
  apartment: 'apartment', flat: 'apartment', residential: 'apartment', villa: 'villa', bungalow: 'villa', rowhouse: 'row_house',
  penthouse: 'penthouse', studio: 'studio', '1rk': 'studio', rk: 'studio', pg: 'pg_coliving', coliving: 'pg_coliving',
  office: 'office', officespace: 'office', shop: 'shop', retail: 'shop', showroom: 'showroom', warehouse: 'warehouse', godown: 'warehouse',
  land: 'land', plot: 'land', building: 'building',
};
const FURNISHING: Record<string, string> = {
  unfurnished: 'unfurnished', none: 'unfurnished', no: 'unfurnished', semi: 'semi_furnished', semifurnished: 'semi_furnished',
  full: 'fully_furnished', fully: 'fully_furnished', furnished: 'fully_furnished', fullyfurnished: 'fully_furnished',
  bareshell: 'bare_shell', warmshell: 'warm_shell', plugandplay: 'plug_and_play',
};
const STATUSES: Record<string, string> = {
  draft: 'draft', available: 'available', active: 'available', live: 'available', onhold: 'on_hold', hold: 'on_hold',
  underoffer: 'under_offer', sold: 'sold', rented: 'rented', let: 'rented', offmarket: 'off_market', expired: 'expired',
};
const COMMERCIAL = new Set(['office', 'shop', 'showroom', 'warehouse']);

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

const opt = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === undefined || v === '' ? undefined : v), t.optional());

const lookup = (table: Record<string, string>, what: string) =>
  z.string().transform((s, ctx) => {
    const v = table[key(s)];
    if (!v) {
      ctx.addIssue({ code: 'custom', message: `"${s}" is not a known ${what}` });
      return z.NEVER;
    }
    return v;
  });

const money = z.string().transform((s, ctx) => {
  const p = parseINR(s);
  if (p == null || p <= 0) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not an amount (try 85000, 85K, 1.25 Cr)` });
    return z.NEVER;
  }
  return p;
});

const num = (what: string, min = 0, max = 1_000_000) =>
  z.string().transform((s, ctx) => {
    const n = Number(s.replace(/[, ]/g, '').replace(/sq\.?ft|sqft|sft/gi, ''));
    if (!Number.isFinite(n) || n < min || n > max) {
      ctx.addIssue({ code: 'custom', message: `"${s}" is not a valid ${what}` });
      return z.NEVER;
    }
    return n;
  });

const bhk = z.string().transform((s, ctx) => {
  const t = s.toLowerCase().replace(/\s+/g, '');
  if (/^1?rk$/.test(t)) return 0.5;
  const m = /^(\d+(?:\.5)?)(bhk|bed|bedroom|bedrooms|br)?$/.exec(t);
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isFinite(n) || n < 0.5 || n > 10) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not a BHK (try 2, 2 BHK, 1 RK)` });
    return z.NEVER;
  }
  return n;
});

const isoDate = z.string().transform((s, ctx) => {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t); // dd/mm/yyyy (Indian)
  if (m) {
    const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    const d = Number(m[1]);
    const mo = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  if (/^immediate|now|ready$/i.test(t)) return new Date().toISOString().slice(0, 10);
  ctx.addIssue({ code: 'custom', message: `"${s}" is not a date (use DD/MM/YYYY)` });
  return z.NEVER;
});

const phone = z.string().transform((s, ctx) => {
  const digits = s.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  if (ten.length !== 10) {
    ctx.addIssue({ code: 'custom', message: `"${s}" is not a 10 digit mobile number` });
    return z.NEVER;
  }
  return `+91${ten}`;
});

export const listingRowSchema = z
  .object({
    listingType: lookup(LISTING_TYPES, 'listing type (Rent, Sale, Lease, New project)'),
    propertyType: opt(lookup(PROPERTY_TYPES, 'property type')),
    microMarket: z.string({ error: 'Area is required' }).min(2, 'Area is required'),
    building: opt(z.string().max(120)),
    title: opt(z.string().max(160)),
    bhk: opt(bhk),
    carpetSqft: opt(num('carpet area', 50, 200_000)),
    builtUpSqft: opt(num('built-up area', 50, 300_000)),
    price: opt(money),
    rent: opt(money),
    deposit: opt(money),
    maintenance: opt(money),
    furnishing: opt(lookup(FURNISHING, 'furnishing')),
    floor: opt(num('floor', -3, 120)),
    totalFloors: opt(num('total floors', 1, 150)),
    parking: opt(num('parking count', 0, 50)),
    availableFrom: opt(isoDate),
    status: opt(lookup(STATUSES, 'status')),
    description: opt(z.string().max(5000)),
    ownerName: opt(z.string().max(120)),
    ownerPhone: opt(phone),
    internalNotes: opt(z.string().max(2000)),
  })
  .superRefine((r, ctx) => {
    const rental = r.listingType === 'rent' || r.listingType === 'lease';
    if (rental && r.rent == null) ctx.addIssue({ code: 'custom', path: ['rent'], message: 'Rent is required for rent and lease listings' });
    if (!rental && r.price == null) ctx.addIssue({ code: 'custom', path: ['price'], message: 'Price is required for sale listings' });
    if (r.floor != null && r.totalFloors != null && r.floor > r.totalFloors) {
      ctx.addIssue({ code: 'custom', path: ['floor'], message: 'Floor is above total floors' });
    }
  })
  .transform((r) => {
    const propertyType = r.propertyType ?? 'apartment';
    return { ...r, propertyType, segment: COMMERCIAL.has(propertyType) ? ('commercial' as const) : ('residential' as const) };
  });

export type ListingImportRow = z.output<typeof listingRowSchema>;

export const listingsSpec: ImportSpec<ListingImportRow> = {
  entity: 'listings',
  label: 'Listings',
  module: 'listings',
  rowSchema: listingRowSchema as unknown as ImportSpec<ListingImportRow>['rowSchema'],
  fields: [
    { key: 'listingType', label: 'Listing type', required: true, aliases: ['type', 'for', 'deal type', 'transaction', 'rent or sale', 'purpose'] },
    { key: 'propertyType', label: 'Property type', aliases: ['property', 'unit type', 'category'] },
    { key: 'microMarket', label: 'Area', required: true, aliases: ['locality', 'location', 'micro market', 'micromarket', 'area name', 'sub area'] },
    { key: 'building', label: 'Building', aliases: ['society', 'building name', 'project', 'complex', 'tower'] },
    { key: 'title', label: 'Title', aliases: ['listing title', 'heading', 'name'] },
    { key: 'bhk', label: 'BHK', aliases: ['bedrooms', 'beds', 'config', 'configuration', 'bhk type'] },
    { key: 'carpetSqft', label: 'Carpet area (sq ft)', aliases: ['carpet', 'carpet area', 'carpet sqft', 'area'] },
    { key: 'builtUpSqft', label: 'Built-up area (sq ft)', aliases: ['built up', 'builtup', 'built up area'] },
    { key: 'price', label: 'Price', aliases: ['sale price', 'expected price', 'asking price', 'cost', 'quote'] },
    { key: 'rent', label: 'Rent per month', aliases: ['rent', 'monthly rent', 'rental', 'lease rent'] },
    { key: 'deposit', label: 'Deposit', aliases: ['security deposit', 'advance'] },
    { key: 'maintenance', label: 'Maintenance per month', aliases: ['maintenance', 'society charges'] },
    { key: 'furnishing', label: 'Furnishing', aliases: ['furnished', 'furniture', 'furnishing status'] },
    { key: 'floor', label: 'Floor', aliases: ['floor no', 'floor number'] },
    { key: 'totalFloors', label: 'Total floors', aliases: ['floors', 'total floor'] },
    { key: 'parking', label: 'Parking', aliases: ['car parking', 'parkings', 'parking count'] },
    { key: 'availableFrom', label: 'Available from', aliases: ['available', 'availability', 'possession', 'move in'] },
    { key: 'status', label: 'Status', aliases: ['listing status', 'state'] },
    { key: 'description', label: 'Description', aliases: ['details', 'about', 'remarks for website'] },
    { key: 'ownerName', label: 'Owner name', aliases: ['owner', 'landlord', 'landlord name', 'seller'] },
    { key: 'ownerPhone', label: 'Owner phone', aliases: ['owner mobile', 'owner number', 'landlord phone', 'owner contact', 'mobile'] },
    { key: 'internalNotes', label: 'Internal notes', aliases: ['notes', 'remarks', 'comments'] },
  ],
  sample: [
    { listingType: 'Rent', propertyType: 'Apartment', microMarket: 'Lokhandwala', bhk: '2', carpetSqft: '750', rent: '85000', deposit: '4 L', furnishing: 'Semi', floor: '7', totalFloors: '14', parking: '1', availableFrom: '01/02/2027', ownerName: 'Sample Owner Demo', ownerPhone: '+91 90000 80001' },
    { listingType: 'Sale', propertyType: 'Apartment', microMarket: 'Versova', bhk: '3', carpetSqft: '1100', price: '3.4 Cr', furnishing: 'Unfurnished', parking: '2' },
  ],
};
