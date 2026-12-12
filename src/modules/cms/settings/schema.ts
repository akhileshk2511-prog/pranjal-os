// Global site settings (F12.7). Blank fields fall back to the organisation profile, so nothing is
// shown publicly until someone at the firm fills it in.
import { z } from 'zod';
import { isIndianMobile } from '@/modules/leads/capture-schema';

const opt = (max: number) => z.string().trim().max(max).default('');
const httpsUrl = z.string().trim().max(300).default('').refine((v) => !v || /^https:\/\/[^\s]+$/.test(v), 'Use a full https:// link');
const phone = z.string().trim().max(20).default('').refine((v) => !v || isIndianMobile(v) || /^\+?[\d ]{8,15}$/.test(v), 'Use a 10 digit mobile or a landline with STD code');

export const contactSettings = z.object({ phone, whatsapp: phone, email: z.union([z.literal(''), z.email('Check the email')]).default(''), address: opt(300) });
export const socialSettings = z.object({ instagram: httpsUrl, facebook: httpsUrl, youtube: httpsUrl, linkedin: httpsUrl, x: httpsUrl });
export const announcementSettings = z.object({
  enabled: z.boolean().default(false),
  text: opt(140),
  href: z.string().trim().max(300).default('').refine((v) => !v || v.startsWith('/') || v.startsWith('https://'), 'Use a site path or an https:// link'),
});

export const SETTINGS_SCHEMAS = { contact: contactSettings, social: socialSettings, announcement: announcementSettings } as const;
export type SettingsKey = keyof typeof SETTINGS_SCHEMAS;

export const saveSettingsInput = z.discriminatedUnion('key', [
  z.object({ key: z.literal('contact'), value: contactSettings }),
  z.object({ key: z.literal('social'), value: socialSettings }),
  z.object({ key: z.literal('announcement'), value: announcementSettings }),
]);

export interface SiteSettings {
  contact: z.output<typeof contactSettings>;
  social: z.output<typeof socialSettings>;
  announcement: z.output<typeof announcementSettings>;
}

export function parseSettings(rows: { key: string; value: unknown }[]): SiteSettings {
  const get = <K extends SettingsKey>(k: K) => {
    const r = SETTINGS_SCHEMAS[k].safeParse(rows.find((x) => x.key === k)?.value ?? {});
    return (r.success ? r.data : SETTINGS_SCHEMAS[k].parse({})) as SiteSettings[K];
  };
  return { contact: get('contact'), social: get('social'), announcement: get('announcement') };
}

/** E.164 for an Indian mobile typed loosely ("98200 12345" to "+919820012345"). */
export function toE164(v: string): string {
  const d = v.replace(/\D/g, '');
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith('91')) return `+${d}`;
  return v.startsWith('+') ? `+${d}` : d;
}
