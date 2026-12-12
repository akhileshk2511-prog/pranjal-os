import { z } from 'zod';

const uuid = z.uuid();
const money = z.number().int().min(0).max(1_00_00_000_00);

export const createRequestInput = z.object({
  propertyId: uuid,
  leaseId: uuid.nullish(),
  title: z.string().trim().min(3, 'Say what needs fixing').max(140),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(['plumbing', 'electrical', 'appliance', 'carpentry', 'painting', 'pest', 'society', 'other']).default('other'),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  raisedByContactId: uuid.nullish(),
  visibleToTenant: z.boolean().default(true),
  visibleToLandlord: z.boolean().default(true),
});

export const updateRequestInput = z.object({
  id: uuid,
  assignedUserId: uuid.nullish(),
  vendorContactId: uuid.nullish(),
  estimatePaise: money.nullish(),
  actualCostPaise: money.nullish(),
  costBorneBy: z.enum(['owner', 'tenant', 'agency']).nullish(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  visibleToTenant: z.boolean().optional(),
  visibleToLandlord: z.boolean().optional(),
});

export const moveRequestInput = z.object({
  id: uuid,
  to: z.enum(['open', 'acknowledged', 'awaiting_owner_approval', 'in_progress', 'resolved', 'closed', 'rejected']),
  note: z.string().trim().max(500).optional(),
});

export const approveRequestInput = z.object({ id: uuid });
