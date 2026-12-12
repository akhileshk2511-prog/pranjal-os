// UTM builder: tagged links per channel, so every web lead carries its campaign.
// utm_campaign is always the campaign code, which is how captureLead attributes the lead.

export interface UtmParams {
  source: string;
  medium: string;
  campaign: string;
  content?: string | null;
  term?: string | null;
}

export interface ChannelPreset {
  key: string;
  label: string;
  source: string;
  medium: string;
  /** Short hint shown next to the generated link. */
  hint: string;
}

/** Presets used by the wizard's UTM builder. Medium values follow GA4 default channel grouping. */
export const UTM_PRESETS: ChannelPreset[] = [
  { key: 'meta_ads', label: 'Meta ads (Facebook, Instagram)', source: 'facebook', medium: 'paid_social', hint: 'Paste as the ad website URL' },
  { key: 'instagram_bio', label: 'Instagram bio or story', source: 'instagram', medium: 'social', hint: 'Link in bio or story sticker' },
  { key: 'google_search', label: 'Google search ads', source: 'google', medium: 'cpc', hint: 'Final URL suffix or tracking template' },
  { key: 'whatsapp', label: 'WhatsApp broadcast', source: 'whatsapp', medium: 'messaging', hint: 'Share in broadcasts and status' },
  { key: 'email', label: 'Email newsletter', source: 'newsletter', medium: 'email', hint: 'Use on buttons in the email' },
  { key: 'sms', label: 'SMS', source: 'sms', medium: 'sms', hint: 'Shorten before sending, DLT templates allow one URL' },
  { key: 'print_qr', label: 'Print or hoarding QR code', source: 'print', medium: 'offline', hint: 'Encode in the QR on the hoarding or flyer' },
  { key: 'youtube', label: 'YouTube description', source: 'youtube', medium: 'video', hint: 'First line of the video description' },
];

/** Lowercase, spaces to underscores, keeps letters, digits, dash, underscore and dot. */
export function utmValue(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 100);
}

/** Adds utm_* to a URL, replacing any existing utm_* params and keeping the rest and the hash. */
export function buildTaggedUrl(base: string, p: UtmParams): string {
  const url = new URL(base);
  for (const k of [...url.searchParams.keys()]) if (k.startsWith('utm_')) url.searchParams.delete(k);
  url.searchParams.set('utm_source', utmValue(p.source));
  url.searchParams.set('utm_medium', utmValue(p.medium));
  url.searchParams.set('utm_campaign', utmValue(p.campaign));
  if (p.content) url.searchParams.set('utm_content', utmValue(p.content));
  if (p.term) url.searchParams.set('utm_term', utmValue(p.term));
  return url.toString();
}

export function presetLinks(base: string, campaignCode: string, content?: string | null): { preset: ChannelPreset; url: string }[] {
  return UTM_PRESETS.map((preset) => ({
    preset,
    url: buildTaggedUrl(base, { source: preset.source, medium: preset.medium, campaign: campaignCode, content: content ?? null }),
  }));
}

/** Campaign code from a name: "Lokhandwala rentals Meta" to "lokhandwala-rentals-meta". */
export function campaignCodeFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/** Tracking email local part for a campaign code: leads+{code}@{domain}. */
export function trackingEmailFor(code: string, domain = 'inbound.local'): string {
  return `leads+${code}@${domain}`;
}
