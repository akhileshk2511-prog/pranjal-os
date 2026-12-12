import { z } from 'zod';

const uuid = z.uuid();
export const conditionSchema = z.enum(['good', 'fair', 'damaged', 'missing']);

export const checklistItemSchema = z.object({
  room: z.string().trim().min(1).max(80),
  item: z.string().trim().min(1).max(120),
  condition: conditionSchema,
  note: z.string().trim().max(500).optional(),
  mediaIds: z.array(uuid).max(12).optional(),
});

export const meterSchema = z.object({
  meter: z.string().trim().min(1).max(40),
  reading: z.number().min(0).max(99_999_999),
  mediaId: uuid.optional(),
});

export const createInspectionInput = z.object({
  propertyId: uuid,
  leaseId: uuid.nullish(),
  kind: z.enum(['move_in', 'move_out', 'periodic']),
  scheduledAt: z.iso.datetime({ offset: true }).nullish(),
  inspectorUserId: uuid.nullish(),
});

export const saveInspectionInput = z.object({
  id: uuid,
  checklist: z.array(checklistItemSchema).min(1).max(250),
  meterReadings: z.array(meterSchema).max(10),
});

export const completeInspectionInput = z.object({
  id: uuid,
  /** Agreed damages for a move-out, in paise. Leave out to use the suggestion. */
  damagesPaise: z.number().int().min(0).max(1_00_00_000_00).nullish(),
});

export const signInspectionInput = z.object({ id: uuid, party: z.enum(['tenant', 'landlord']) });
