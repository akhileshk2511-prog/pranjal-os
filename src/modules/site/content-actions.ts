'use server';
// Owner listing form ("Sell or rent your property"). Folds the property details into the enquiry message and
// delegates to the shared website enquiry action, so consent, rate limits, UTM touches and lead capture
// behave exactly like every other public form.
import { z } from 'zod';
import { submitEnquiry, type EnquiryState } from './enquiry-actions';

const ownerSchema = z.object({
  purpose: z.enum(['sell', 'let_out']),
  propertyType: z.string().max(40).optional(),
  bhk: z.string().max(10).optional(),
  locality: z.string().max(80).optional(),
  building: z.string().max(120).optional(),
  carpet: z.string().max(12).optional(),
  expected: z.string().max(40).optional(),
  availableFrom: z.string().max(20).optional(),
  notes: z.string().max(800).optional(),
});

const LABELS: Record<string, string> = {
  propertyType: 'Type', bhk: 'BHK', locality: 'Locality', building: 'Building or society', carpet: 'Carpet area (sq ft)',
  expected: 'Expected price or rent', availableFrom: 'Available from', notes: 'Notes',
};

export async function submitOwnerListing(prev: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const get = (k: string) => {
    const v = fd.get(k);
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  const parsed = ownerSchema.safeParse({
    purpose: get('purpose'), propertyType: get('propertyType'), bhk: get('bhk'), locality: get('locality'), building: get('building'),
    carpet: get('carpet'), expected: get('expected'), availableFrom: get('availableFrom'), notes: get('notes'),
  });
  if (!parsed.success) return { status: 'error', message: 'Please choose whether you want to sell or rent out.' };
  const d = parsed.data;
  const lines = [
    `Owner listing request: ${d.purpose === 'sell' ? 'sell' : 'rent out'}`,
    ...Object.entries(d)
      .filter(([k, v]) => k !== 'purpose' && v)
      .map(([k, v]) => `${LABELS[k] ?? k}: ${v}`),
  ];
  const out = new FormData();
  for (const k of ['name', 'phone', 'email', 'consent', 'marketing', 'pageUrl', 'company_website']) {
    const v = fd.get(k);
    if (typeof v === 'string') out.set(k, v);
  }
  out.set('kind', 'owner_listing');
  out.set('intent', d.purpose);
  out.set('message', lines.join('\n').slice(0, 1500));
  return submitEnquiry(prev, out);
}
