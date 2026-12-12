import { z } from 'zod';

const uuid = z.uuid();

export const createKeyInput = z.object({
  propertyId: uuid,
  label: z.string().trim().min(2, 'Describe the key set').max(120),
  tagNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9-]*$/, 'Letters, numbers and dashes only').optional(),
  copies: z.number().int().min(1).max(20).default(1),
  location: z.string().trim().max(60).optional(),
});

export const moveKeyInput = z.object({
  keyId: uuid,
  action: z.enum(['check_out', 'check_in', 'handover', 'returned_to_owner', 'lost']),
  toHolderType: z.enum(['agent', 'owner', 'tenant', 'vendor', 'other']).nullish(),
  toUserId: uuid.nullish(),
  toContactId: uuid.nullish(),
  visitId: uuid.nullish(),
  purpose: z.string().trim().max(200).optional(),
  dueBackAt: z.iso.datetime({ offset: true }).nullish(),
});
