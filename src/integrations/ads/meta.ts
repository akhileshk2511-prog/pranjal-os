// Meta (Facebook and Instagram) Lead Ads.
// Flow in production: Meta calls /api/webhooks/meta with a `leadgen` change (page id, form id, leadgen id),
// signed with X-Hub-Signature-256 using the app secret. We then fetch the lead's field_data from the
// Graph API with the page token. In mock mode the field data rides along in the webhook body and
// pages/forms come from the fixtures below.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NormalizedLead } from '@/integrations/portals/types';
import { graphBase } from '@/integrations/meta/graph';
import { isLive } from './live';

export interface MetaQuestion {
  key: string; // full_name, phone_number, email, or a custom question key
  label: string;
}
export interface MetaForm {
  id: string;
  name: string;
  questions: MetaQuestion[];
}
export interface MetaPage {
  id: string;
  name: string;
  forms: MetaForm[];
}
export interface MetaFieldDatum {
  name: string;
  values: string[];
}
export interface MetaLead {
  id: string;
  created_time: string;
  form_id: string;
  ad_id?: string;
  ad_name?: string;
  adset_name?: string;
  campaign_name?: string;
  platform?: 'fb' | 'ig';
  field_data: MetaFieldDatum[];
}

/** Per-form mapping saved in Settings > Integrations > Meta Lead Ads. */
export interface MetaFormMapping {
  formId: string;
  pageId: string;
  formName: string;
  enabled: boolean;
  campaignId?: string | null;
  sourceKey: string; // meta_lead_ads by default
  subSource?: string | null;
  projectId?: string | null;
  intent?: 'buy' | 'rent' | 'lease' | 'invest' | null;
  /** question key -> CRM field (name, phone, email, message, locality, budget, bhk, ignore) */
  fields: Record<string, string>;
  /** Extra UTM values stamped on every lead from this form. */
  utm?: { utmSource?: string; utmMedium?: string; utmCampaign?: string };
}

export const DEFAULT_FIELD_MAP: Record<string, string> = {
  full_name: 'name',
  first_name: 'first_name',
  last_name: 'last_name',
  phone_number: 'phone',
  email: 'email',
  city: 'locality',
};

// ---------- mock catalogue (clearly fake ids) ----------
export const MOCK_PAGES: MetaPage[] = [
  {
    id: 'mock_page_1001',
    name: 'Pranjal Properties (sample page)',
    forms: [
      {
        id: 'mock_form_rent_2bhk',
        name: 'Andheri West rentals: 2 BHK (sample)',
        questions: [
          { key: 'full_name', label: 'Full name' },
          { key: 'phone_number', label: 'Phone number' },
          { key: 'email', label: 'Email' },
          { key: 'preferred_area', label: 'Preferred area' },
          { key: 'monthly_budget', label: 'Monthly budget' },
        ],
      },
      {
        id: 'mock_form_resale_lokhandwala',
        name: 'Lokhandwala resale homes (sample)',
        questions: [
          { key: 'full_name', label: 'Full name' },
          { key: 'phone_number', label: 'Phone number' },
          { key: 'bhk', label: 'How many bedrooms?' },
          { key: 'budget', label: 'Budget' },
        ],
      },
    ],
  },
];

export function mockMetaLead(formId: string, o: { id: string; name: string; phone10: string; email: string; locality?: string }): MetaLead {
  return {
    id: o.id,
    created_time: new Date().toISOString(),
    form_id: formId,
    ad_id: 'mock_ad_77',
    ad_name: '2 BHK rent carousel (sample)',
    adset_name: 'Andheri West 25 to 45',
    campaign_name: 'Rentals Dec (sample)',
    platform: 'ig',
    field_data: [
      { name: 'full_name', values: [o.name] },
      { name: 'phone_number', values: [`+91${o.phone10}`] },
      { name: 'email', values: [o.email] },
      { name: 'preferred_area', values: [o.locality ?? 'Lokhandwala'] },
      { name: 'monthly_budget', values: ['₹80K to ₹1L'] },
    ],
  };
}

// ---------- signature ----------
export function verifyMetaSignature(appSecret: string, rawBody: string, header: string | null): boolean {
  if (!appSecret || !header) return false;
  const expected = 'sha256=' + createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(header.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- mapping ----------
export function mapMetaLead(lead: MetaLead, mapping: MetaFormMapping | null): NormalizedLead {
  const fields = { ...DEFAULT_FIELD_MAP, ...(mapping?.fields ?? {}) };
  const out: Record<string, string> = {};
  const extras: string[] = [];
  for (const f of lead.field_data) {
    const v = (f.values ?? []).join(', ').trim();
    if (!v) continue;
    const target = fields[f.name];
    if (target && target !== 'ignore') out[target] = out[target] ? `${out[target]} ${v}` : v;
    else if (!target) extras.push(`${f.name.replace(/_/g, ' ')}: ${v}`);
  }
  const name = out.name ?? [out.first_name, out.last_name].filter(Boolean).join(' ');
  return {
    externalId: lead.id,
    name: name && name.length >= 2 ? name : 'Meta lead',
    phone: out.phone ?? '',
    email: out.email,
    message: [out.message, ...extras].filter(Boolean).join('\n') || undefined,
    intent: mapping?.intent ?? undefined,
    hints: { locality: out.locality, budget: out.budget, bhk: out.bhk },
    subSource: mapping?.subSource ?? mapping?.formName ?? lead.form_id,
    formId: lead.form_id,
    adId: lead.ad_id,
    utm: {
      utmSource: mapping?.utm?.utmSource ?? (lead.platform === 'ig' ? 'instagram' : 'facebook'),
      utmMedium: mapping?.utm?.utmMedium ?? 'paid_social',
      utmCampaign: mapping?.utm?.utmCampaign ?? lead.campaign_name,
      utmContent: lead.ad_name,
      utmTerm: lead.adset_name,
    },
    receivedAt: lead.created_time,
  };
}

// ---------- adapter ----------
export interface MetaLeadsAdapter {
  readonly mode: 'mock' | 'live';
  listPages(): Promise<MetaPage[]>;
  fetchLead(leadgenId: string): Promise<MetaLead | null>;
  /** Leads created on a form since a date (historical pull). */
  listFormLeads(formId: string, sinceIso?: string): Promise<MetaLead[]>;
}

const mockStore = new Map<string, MetaLead>();
/** Mock: remember a lead so a later webhook with only the leadgen id can resolve it. */
export function rememberMockLead(l: MetaLead): void {
  mockStore.set(l.id, l);
}

export const metaMock: MetaLeadsAdapter = {
  mode: 'mock',
  async listPages() {
    return MOCK_PAGES;
  },
  async fetchLead(id) {
    return mockStore.get(id) ?? null;
  },
  async listFormLeads(formId) {
    // Three stable sample leads per form, so a repeated pull is idempotent.
    return [1, 2, 3].map((i) =>
      mockMetaLead(formId, { id: `hist_${formId}_${i}`, name: ['Kiran Samplepull', 'Nisha Oldlead', 'Farhan Archiveson'][i - 1]!, phone10: `90000500${i}${formId.length % 10}`, email: `historical${i}@example.com` }),
    );
  },
};

const GRAPH = graphBase();

export const metaLive: MetaLeadsAdapter = {
  mode: 'live',
  async listPages() {
    const token = process.env.META_USER_TOKEN!;
    const res = await fetch(`${GRAPH}/me/accounts?fields=id,name,leadgen_forms{id,name,questions}&access_token=${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error(`Meta pages: HTTP ${res.status}`);
    const j = (await res.json()) as { data: { id: string; name: string; leadgen_forms?: { data: { id: string; name: string; questions?: { key: string; label: string }[] }[] } }[] };
    return j.data.map((p) => ({ id: p.id, name: p.name, forms: (p.leadgen_forms?.data ?? []).map((f) => ({ id: f.id, name: f.name, questions: f.questions ?? [] })) }));
  },
  async fetchLead(id) {
    const token = process.env.META_PAGE_TOKEN!;
    const res = await fetch(`${GRAPH}/${encodeURIComponent(id)}?fields=id,created_time,form_id,ad_id,ad_name,adset_name,campaign_name,platform,field_data&access_token=${encodeURIComponent(token)}`);
    if (!res.ok) return null;
    return (await res.json()) as MetaLead;
  },
  async listFormLeads(formId, sinceIso) {
    const token = process.env.META_PAGE_TOKEN!;
    const filter = sinceIso ? `&filtering=${encodeURIComponent(JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: Math.floor(Date.parse(sinceIso) / 1000) }]))}` : '';
    const res = await fetch(`${GRAPH}/${encodeURIComponent(formId)}/leads?fields=id,created_time,form_id,ad_id,ad_name,adset_name,campaign_name,platform,field_data&limit=100${filter}&access_token=${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error(`Meta leads: HTTP ${res.status}`);
    return ((await res.json()) as { data: MetaLead[] }).data;
  },
};

export function metaAdapter(): MetaLeadsAdapter {
  return isLive('META_APP_SECRET', 'META_PAGE_TOKEN', 'META_USER_TOKEN') ? metaLive : metaMock;
}
