import { z } from 'zod';

export const audienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tag'), tagIds: z.array(z.uuid()).min(1).max(20) }),
  z.object({
    kind: z.literal('leads'),
    intents: z.array(z.enum(['buy', 'rent', 'lease', 'sell', 'let_out'])).max(5).default([]),
    stageIds: z.array(z.uuid()).max(50).default([]),
    microMarketIds: z.array(z.uuid()).max(50).default([]),
    openOnly: z.boolean().default(true),
  }),
  z.object({ kind: z.literal('segment'), segmentId: z.uuid() }),
  z.object({ kind: z.literal('contacts'), contactIds: z.array(z.uuid()).min(1).max(5000) }),
]);
export type Audience = z.infer<typeof audienceSchema>;

export const broadcastChannel = z.enum(['whatsapp', 'sms']);

export const previewAudienceInput = z.object({ channel: z.enum(['whatsapp', 'sms', 'email']), templateId: z.uuid().optional(), audience: audienceSchema });

export const createBroadcastInput = z.object({
  name: z.string().trim().min(3).max(120),
  channel: broadcastChannel,
  templateId: z.uuid(),
  audience: audienceSchema,
  /** ISO time; empty means send now. */
  scheduledAt: z.iso.datetime({ offset: true }).optional(),
  throttlePerMinute: z.number().int().min(10).max(1000).default(60),
  sendNow: z.boolean().default(true),
});

export const broadcastIdInput = z.object({ id: z.uuid() });

export const DEFAULT_AUDIENCE: Audience = { kind: 'leads', intents: [], stageIds: [], microMarketIds: [], openOnly: true };
