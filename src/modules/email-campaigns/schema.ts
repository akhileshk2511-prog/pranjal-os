import { z } from 'zod';
import { audienceSchema, DEFAULT_AUDIENCE, type Audience } from '@/modules/broadcasts/schema';

export const emailDesign = z.object({
  preheader: z.string().trim().max(150).default(''),
  intro: z.string().trim().min(1, 'Write an opening').max(5000),
  listingIds: z.array(z.uuid()).max(6).default([]),
  outro: z.string().trim().max(3000).default(''),
  ctaLabel: z.string().trim().max(40).default(''),
  ctaUrl: z.union([z.url(), z.literal('')]).default(''),
});
export type EmailDesign = z.infer<typeof emailDesign> & { broadcastId?: string; audience?: z.infer<typeof audienceSchema>; audienceLabel?: string };

export const saveEmailCampaignInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(3).max(120),
  subject: z.string().trim().min(3).max(150),
  fromName: z.string().trim().min(2).max(80),
  design: emailDesign,
  audience: audienceSchema,
});

export const sendEmailCampaignInput = z.object({ id: z.uuid(), scheduledAt: z.iso.datetime({ offset: true }).optional() });
export const emailCampaignIdInput = z.object({ id: z.uuid() });

export interface EditorListing {
  id: string;
  label: string;
}

export interface EditorValue {
  id?: string;
  name: string;
  subject: string;
  fromName: string;
  preheader: string;
  intro: string;
  listingIds: string[];
  outro: string;
  ctaLabel: string;
  ctaUrl: string;
  audience: Audience;
}

export const BLANK_EMAIL = (fromName: string): EditorValue => ({
  name: '',
  subject: 'New homes for you, {{first_name}}',
  fromName,
  preheader: 'Handpicked this week in Andheri West',
  intro: 'Hi {{first_name}},\n\nHere are a few homes that came in this week and fit what you asked us about.',
  listingIds: [],
  outro: 'Reply to this email or WhatsApp us to fix a visit.',
  ctaLabel: '',
  ctaUrl: '',
  audience: DEFAULT_AUDIENCE,
});

