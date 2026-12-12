// Google Ads lead form extensions push a JSON webhook. The body carries `google_key`, the secret you
// type into the Google Ads form setup, which we compare in constant time.
import { timingSafeEqual } from 'node:crypto';
import type { NormalizedLead } from '@/integrations/portals/types';

export interface GoogleLeadWebhook {
  lead_id: string;
  api_version?: string;
  form_id?: number | string;
  campaign_id?: number | string;
  adgroup_id?: number | string;
  creative_id?: number | string;
  gcl_id?: string;
  google_key: string;
  is_test?: boolean;
  user_column_data: { column_id: string; column_name?: string; string_value: string }[];
}

export function verifyGoogleKey(expected: string, given: unknown): boolean {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseGoogleLead(body: GoogleLeadWebhook): { ok: true; lead: NormalizedLead } | { ok: false; error: string } {
  if (!body?.lead_id) return { ok: false, error: 'Missing lead_id' };
  const col = (id: string): string | undefined => body.user_column_data?.find((c) => c.column_id === id)?.string_value?.trim() || undefined;
  const phone = col('PHONE_NUMBER');
  if (!phone) return { ok: false, error: 'Missing PHONE_NUMBER' };
  const name = col('FULL_NAME') ?? [col('FIRST_NAME'), col('LAST_NAME')].filter(Boolean).join(' ');
  const extras = (body.user_column_data ?? [])
    .filter((c) => !['FULL_NAME', 'FIRST_NAME', 'LAST_NAME', 'PHONE_NUMBER', 'EMAIL', 'CITY'].includes(c.column_id))
    .map((c) => `${c.column_name ?? c.column_id}: ${c.string_value}`);
  return {
    ok: true,
    lead: {
      externalId: body.lead_id,
      name: name && name.length >= 2 ? name : 'Google lead',
      phone,
      email: col('EMAIL'),
      message: extras.join('\n') || undefined,
      hints: { city: col('CITY') },
      formId: body.form_id != null ? String(body.form_id) : undefined,
      subSource: body.form_id != null ? `Google form ${body.form_id}` : 'Google lead form',
      utm: { utmSource: 'google', utmMedium: 'cpc', utmCampaign: body.campaign_id != null ? String(body.campaign_id) : undefined, gclid: body.gcl_id },
    },
  };
}

export function googleFixture(o: { id: string; name: string; phone10: string; email: string; key: string }): GoogleLeadWebhook {
  return {
    lead_id: o.id,
    api_version: '1.0',
    form_id: 4242,
    campaign_id: 9001,
    gcl_id: 'sample-gclid-123',
    google_key: o.key,
    is_test: true,
    user_column_data: [
      { column_id: 'FULL_NAME', string_value: o.name },
      { column_id: 'PHONE_NUMBER', string_value: `+91${o.phone10}` },
      { column_id: 'EMAIL', string_value: o.email },
      { column_id: 'CITY', string_value: 'Mumbai' },
      { column_id: 'SERVICE', column_name: 'Looking for', string_value: '3 BHK resale in Versova (sample)' },
    ],
  };
}
