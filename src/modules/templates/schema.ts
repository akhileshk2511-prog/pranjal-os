import { z } from 'zod';

export const CHANNELS = ['whatsapp', 'sms', 'email'] as const;
export const CATEGORIES = ['marketing', 'utility', 'service', 'transactional', 'authentication'] as const;

export const variableSchema = z.object({
  key: z.string().regex(/^[a-z0-9_]{1,30}$/, 'Lower-case letters, digits and underscores'),
  field: z.string().min(1),
  fallback: z.string().max(60),
});

export const saveTemplateInput = z.object({
  id: z.uuid().optional(),
  channel: z.enum(CHANNELS),
  name: z.string().trim().regex(/^[a-z0-9_]{3,60}$/, '3 to 60 lower-case letters, digits or underscores'),
  category: z.enum(CATEGORIES),
  language: z.enum(['en', 'hi', 'mr']).default('en'),
  subject: z.string().trim().max(150).nullish(),
  body: z.string().trim().min(1, 'Write the message').max(20_000),
  footer: z.string().trim().max(60).nullish(),
  variables: z.array(variableSchema).max(20).default([]),
  buttons: z.array(z.object({ kind: z.enum(['quick_reply', 'url', 'call']), label: z.string().min(1).max(25), value: z.string().max(2000).optional() })).max(3).default([]),
  dltTemplateId: z.string().trim().regex(/^\d{19}$/, 'DLT template ids are 19 digits').nullish().or(z.literal('')),
  senderId: z.string().trim().regex(/^([A-Z]{6}|\d{6})$/, '6 capital letters, or 6 digits for promotional').nullish().or(z.literal('')),
});
export type SaveTemplateInput = z.infer<typeof saveTemplateInput>;

export const idInput = z.object({ id: z.uuid() });
