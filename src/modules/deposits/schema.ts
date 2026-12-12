import { z } from 'zod';

export const depositEventInput = z.object({
  leaseId: z.uuid(),
  event: z.enum(['received', 'transferred_to_landlord', 'deduction', 'refund']),
  amountPaise: z.number().int().positive('Enter an amount above zero').max(1_000_000_000_00),
  holder: z.enum(['held_by_pranjal', 'held_by_landlord']).default('held_by_pranjal'),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date'),
  reference: z.string().trim().max(80).nullish(),
  note: z.string().trim().max(500).nullish(),
  proofMediaId: z.uuid().nullish(),
});
export type DepositEventInput = z.input<typeof depositEventInput>;

export const shareStatementInput = z.object({
  leaseId: z.uuid(),
  to: z.array(z.enum(['tenant', 'landlord'])).min(1).default(['tenant', 'landlord']),
});
