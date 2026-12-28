// Contracts for /api/v1/whatsapp/*. The OpenAPI document is generated from these.
import { z } from 'zod';
import { isIndianMobile } from '@/modules/leads/capture-schema';
import { checkInteractive, interactiveShape } from '@/modules/messaging/interactive';

const to = z.string().trim().refine(isIndianMobile, 'Send a 10 digit Indian mobile number').describe('Number of a contact in the CRM, with or without +91');
const replyTo = z.uuid().optional().describe('Id of a message in the same chat to quote');

export const sendWhatsAppBody = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), to, reply_to: replyTo, text: z.string().trim().min(1).max(4096) }),
  z.object({
    type: z.literal('template'),
    to,
    reply_to: replyTo,
    template: z.object({
      name: z.string().min(1).max(60),
      language: z.string().min(2).max(10).default('en'),
      variables: z.record(z.string(), z.string().max(500)).default({}).describe('Values by placeholder name. Missing ones use the fallback saved with the template.'),
    }),
  }),
  z.object({ type: z.literal('interactive'), to, reply_to: replyTo, ...interactiveShape }).superRefine(checkInteractive),
]);

export const whatsappMessageView = z.object({
  id: z.uuid(),
  status: z.enum(['queued', 'sent', 'delivered', 'read', 'failed', 'received']),
  error: z.string().nullable(),
  simulated: z.boolean().describe('True while the CRM is not in live mode: nothing reached a phone'),
  created_at: z.string(),
  delivered_at: z.string().nullable(),
  read_at: z.string().nullable(),
});

export const whatsappTemplatesView = z.object({
  items: z.array(z.object({ name: z.string(), language: z.string(), category: z.string(), body: z.string(), variables: z.array(z.string()) })),
});

type Row = { id: string; status: z.infer<typeof whatsappMessageView>['status']; error: string | null; provider: string; createdAt: Date; deliveredAt: Date | null; readAt: Date | null };

export const toWhatsAppMessageView = (m: Row): z.infer<typeof whatsappMessageView> => ({
  id: m.id,
  status: m.status,
  error: m.error,
  simulated: m.provider === 'mock',
  created_at: m.createdAt.toISOString(),
  delivered_at: m.deliveredAt?.toISOString() ?? null,
  read_at: m.readAt?.toISOString() ?? null,
});
