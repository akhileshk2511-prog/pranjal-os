// Zod input schemas for call queues (client and server safe).
import { z } from 'zod';

export const leadFilterSchema = z.object({
  statuses: z.array(z.enum(['new', 'open', 'won', 'lost', 'junk', 'dormant'])).default(['new', 'open']),
  temperatures: z.array(z.enum(['hot', 'warm', 'cold'])).optional(),
  sourceIds: z.array(z.uuid()).optional(),
  campaignId: z.uuid().optional(),
  ownerIds: z.array(z.uuid()).optional(),
  createdWithinDays: z.number().int().min(1).max(3650).optional(),
  notContactedOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(5000).default(500),
});
export type LeadFilter = z.infer<typeof leadFilterSchema>;

export const uploadRowSchema = z.object({ name: z.string().trim().max(120).default(''), phone: z.string().trim().min(8).max(20) });
export type UploadRow = z.infer<typeof uploadRowSchema>;

export const createQueueSchema = z
  .object({
    name: z.string().trim().min(2, 'Name the list').max(120),
    listKind: z.enum(['enquired', 'cold']),
    mode: z.enum(['manual', 'preview', 'power']).default('preview'),
    campaignId: z.uuid().optional(),
    scriptId: z.uuid().optional(),
    uses140Series: z.boolean().default(false),
    callerIdNumber: z.string().trim().max(20).optional(),
    maxAttempts: z.number().int().min(1).max(10).default(3),
    callingHours: z.object({ from: z.string().regex(/^\d{2}:\d{2}$/), to: z.string().regex(/^\d{2}:\d{2}$/), days: z.array(z.number().int().min(0).max(6)).min(1) }).optional(),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('filter'), filter: leadFilterSchema }),
      z.object({ kind: z.literal('leads'), leadIds: z.array(z.uuid()).min(1).max(5000) }),
      z.object({ kind: z.literal('upload'), rows: z.array(uploadRowSchema).min(1).max(5000) }),
    ]),
    memberIds: z.array(z.uuid()).default([]),
    /** Spread items across members round robin. */
    distribute: z.boolean().default(true),
  });
export type CreateQueueInput = z.input<typeof createQueueSchema>;
