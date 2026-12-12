// Listing writer: title, description and highlights in English, Hindi or Marathi from the listing's own facts.
// Pure. Every output is run through the fair-housing guard before an agent sees it.
import { z } from 'zod';
import { checkFairHousing } from '@/lib/fair-housing';
import { formatINRCompact } from '@/lib/format';

export const LISTING_PROMPT_VERSION = 'listing-writer.v1';
export const LISTING_LANGS = ['en', 'hi', 'mr'] as const;
export type ListingLang = (typeof LISTING_LANGS)[number];
export const LANG_LABEL: Record<ListingLang, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi' };

export const listingCopySchema = z.object({
  title: z.string().min(5).max(140),
  description: z.string().min(20).max(2000),
  highlights: z.array(z.string().min(2).max(80)).min(1).max(6),
});
export type ListingCopy = z.infer<typeof listingCopySchema>;

export interface ListingFacts {
  listingType: 'resale' | 'rent' | 'lease' | 'new_project' | 'pre_leased' | 'redevelopment';
  propertyType: string;
  bhk: number | null;
  carpetSqft: number | null;
  furnishing: string | null;
  floorNumber: number | null;
  parkingCount: number | null;
  pricePaise: number | null;
  rentPaiseMonthly: number | null;
  depositPaise: number | null;
  area: string;
  building: string | null;
  availableFrom: string | null;
  petPolicy: 'allowed' | 'not_allowed' | 'negotiable' | null;
}

const isRent = (f: ListingFacts) => f.listingType === 'rent' || f.listingType === 'lease';

export const LISTING_SYSTEM =
  'You write property listing copy for a Mumbai brokerage website. Use only the facts given; never invent amenities, ' +
  'views, distances, prices or legal status. No em dashes, no exclamation marks, no superlatives like "best" or "luxurious" ' +
  'unless a fact supports it. Never state or imply a preference for or against any religion, community, caste, diet, ' +
  'gender, marital status or nationality. Indian number formats (lakh, crore). Keep property terms people actually use ' +
  '(BHK, carpet, sq ft, society, deposit) in Latin script even in Hindi or Marathi.';

export function buildListingPrompt(f: ListingFacts, lang: ListingLang, strict = false): string {
  const lines = [
    `Write in ${LANG_LABEL[lang]}. Return a title (under 90 characters), a description of 60 to 140 words, and three to five short highlights.`,
    `Type: ${f.listingType}, ${f.propertyType}. BHK: ${f.bhk ?? 'n/a'}. Carpet: ${f.carpetSqft ? `${f.carpetSqft} sq ft` : 'n/a'}. Furnishing: ${f.furnishing ?? 'n/a'}.`,
    `Floor: ${f.floorNumber ?? 'n/a'}. Parking: ${f.parkingCount ?? 'n/a'}. Area: ${f.area}. Building: ${f.building ?? 'n/a'}.`,
    isRent(f)
      ? `Rent: ${f.rentPaiseMonthly ? formatINRCompact(f.rentPaiseMonthly) : 'on request'} a month. Deposit: ${f.depositPaise ? formatINRCompact(f.depositPaise) : 'n/a'}. Available from: ${f.availableFrom ?? 'now'}. Pets: ${f.petPolicy ?? 'ask'}.`
      : `Price: ${f.pricePaise ? formatINRCompact(f.pricePaise) : 'on request'}.`,
  ];
  if (strict) lines.push('Your previous draft mentioned a personal trait of buyers or tenants. Do not mention who may live there at all.');
  return lines.join('\n');
}

/** Problems in any field of the copy; empty when it is safe to show. */
export function copyIssues(c: ListingCopy): string[] {
  return [c.title, c.description, ...c.highlights].flatMap((t) => checkFairHousing(t).map((i) => i.message));
}

const FURNISH: Record<ListingLang, Record<string, string>> = {
  en: { unfurnished: 'unfurnished', semi_furnished: 'semi-furnished', fully_furnished: 'fully furnished', bare_shell: 'bare shell', warm_shell: 'warm shell', plug_and_play: 'plug and play' },
  hi: { unfurnished: 'अनफर्निश्ड', semi_furnished: 'सेमी-फर्निश्ड', fully_furnished: 'फुली फर्निश्ड', bare_shell: 'बेयर शेल', warm_shell: 'वॉर्म शेल', plug_and_play: 'प्लग एंड प्ले' },
  mr: { unfurnished: 'अनफर्निश्ड', semi_furnished: 'सेमी-फर्निश्ड', fully_furnished: 'फुली फर्निश्ड', bare_shell: 'बेअर शेल', warm_shell: 'वॉर्म शेल', plug_and_play: 'प्लग अँड प्ले' },
};

function kind(f: ListingFacts): string {
  if (f.bhk) return `${f.bhk} BHK`;
  return f.propertyType.replace(/_/g, ' ');
}

/** Deterministic offline copy built only from the facts. Never mentions who may live there. */
export function mockListingCopy(f: ListingFacts, lang: ListingLang): ListingCopy {
  const k = kind(f);
  const rent = isRent(f);
  const money = rent ? (f.rentPaiseMonthly ? formatINRCompact(f.rentPaiseMonthly) : null) : f.pricePaise ? formatINRCompact(f.pricePaise) : null;
  const furn = f.furnishing ? FURNISH[lang][f.furnishing] ?? null : null;
  const where = f.building ? `${f.building}, ${f.area}` : f.area;
  if (lang === 'hi') {
    const highlights = [
      f.carpetSqft ? `${f.carpetSqft.toLocaleString('en-IN')} sq ft carpet` : null,
      furn,
      f.floorNumber != null ? `${f.floorNumber} वीं मंज़िल` : null,
      f.parkingCount ? `${f.parkingCount} पार्किंग` : null,
      money ? (rent ? `किराया ${money} प्रति माह` : `कीमत ${money}`) : null,
    ].filter((x): x is string => !!x);
    return {
      title: `${where} में ${k} ${rent ? 'किराए पर' : 'बिक्री के लिए'}`,
      description:
        `${where} में ${furn ? `${furn} ` : ''}${k} ${rent ? 'किराए के लिए उपलब्ध है' : 'बिक्री के लिए उपलब्ध है'}. ` +
        `${f.carpetSqft ? `कार्पेट एरिया ${f.carpetSqft.toLocaleString('en-IN')} sq ft है. ` : ''}` +
        `${money ? (rent ? `किराया ${money} प्रति माह${f.depositPaise ? `, डिपॉज़िट ${formatINRCompact(f.depositPaise)}` : ''}. ` : `कीमत ${money}. `) : ''}` +
        'विज़िट तय करने या और जानकारी के लिए हमसे संपर्क करें.',
      highlights: highlights.length ? highlights.slice(0, 5) : [k],
    };
  }
  if (lang === 'mr') {
    const highlights = [
      f.carpetSqft ? `${f.carpetSqft.toLocaleString('en-IN')} sq ft carpet` : null,
      furn,
      f.floorNumber != null ? `${f.floorNumber} वा मजला` : null,
      f.parkingCount ? `${f.parkingCount} पार्किंग` : null,
      money ? (rent ? `भाडे ${money} दरमहा` : `किंमत ${money}`) : null,
    ].filter((x): x is string => !!x);
    return {
      title: `${where} येथे ${k} ${rent ? 'भाड्याने' : 'विक्रीसाठी'}`,
      description:
        `${where} येथे ${furn ? `${furn} ` : ''}${k} ${rent ? 'भाड्याने उपलब्ध आहे' : 'विक्रीसाठी उपलब्ध आहे'}. ` +
        `${f.carpetSqft ? `कार्पेट एरिया ${f.carpetSqft.toLocaleString('en-IN')} sq ft आहे. ` : ''}` +
        `${money ? (rent ? `भाडे ${money} दरमहा${f.depositPaise ? `, डिपॉझिट ${formatINRCompact(f.depositPaise)}` : ''}. ` : `किंमत ${money}. `) : ''}` +
        'भेट ठरवण्यासाठी किंवा अधिक माहितीसाठी आमच्याशी संपर्क साधा.',
      highlights: highlights.length ? highlights.slice(0, 5) : [k],
    };
  }
  const highlights = [
    f.carpetSqft ? `${f.carpetSqft.toLocaleString('en-IN')} sq ft carpet` : null,
    furn ? furn[0]!.toUpperCase() + furn.slice(1) : null,
    f.floorNumber != null ? `Floor ${f.floorNumber}` : null,
    f.parkingCount ? `${f.parkingCount} parking` : null,
    rent && f.availableFrom ? `Available from ${f.availableFrom}` : null,
    rent && f.petPolicy === 'allowed' ? 'Pets allowed' : null,
  ].filter((x): x is string => !!x);
  return {
    title: `${k}${f.carpetSqft ? `, ${f.carpetSqft.toLocaleString('en-IN')} sq ft` : ''} ${rent ? 'for rent' : 'for sale'} in ${where}`.slice(0, 140),
    description:
      `A ${furn ? `${furn} ` : ''}${k} ${rent ? 'for rent' : 'for sale'} in ${where}. ` +
      `${f.carpetSqft ? `The carpet area is ${f.carpetSqft.toLocaleString('en-IN')} sq ft${f.floorNumber != null ? ` on floor ${f.floorNumber}` : ''}. ` : ''}` +
      `${money ? (rent ? `Rent is ${money} a month${f.depositPaise ? ` with a deposit of ${formatINRCompact(f.depositPaise)}` : ''}. ` : `The asking price is ${money}. `) : ''}` +
      'Contact us to see it or to ask for more details.',
    highlights: highlights.length ? highlights.slice(0, 5) : [k],
  };
}
