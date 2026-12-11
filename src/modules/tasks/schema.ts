import { z } from 'zod';
import { TASK_TYPES } from './service';

const iso = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/));

export const taskInput = z.object({
  id: z.string().uuid().optional(),
  type: z.enum(TASK_TYPES),
  title: z.string().trim().min(1, 'Add a title').max(200),
  description: z.string().trim().max(4000).optional().nullable(),
  assigneeId: z.string().uuid().optional().nullable(),
  leadId: z.string().uuid().optional().nullable(),
  contactId: z.string().uuid().optional().nullable(),
  listingId: z.string().uuid().optional().nullable(),
  dueAt: iso.optional().nullable(),
  /** Minutes before due to remind; null for no reminder. */
  remindBeforeMinutes: z.number().int().min(0).max(10080).optional().nullable(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  recurrenceRule: z
    .string()
    .regex(/^FREQ=(DAILY|WEEKLY|MONTHLY)(;[A-Z]+=[A-Z0-9,]+)*$/, 'Unsupported repeat rule')
    .optional()
    .nullable(),
});
export type TaskInput = z.input<typeof taskInput>;

export const completeInput = z.object({ id: z.string().uuid(), done: z.boolean(), outcome: z.string().trim().max(500).optional().nullable() });
export const snoozeInput = z.object({ id: z.string().uuid(), until: iso });
export const deleteInput = z.object({ id: z.string().uuid(), deleted: z.boolean() });
