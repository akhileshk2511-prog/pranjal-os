import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');
const money = z.number().int().nonnegative().max(1_000_000_000_00);

export const createLeaseInput = z
  .object({
    listingId: z.uuid().nullish(),
    propertyId: z.uuid().nullish(),
    licensorContactId: z.uuid({ message: 'Pick the landlord' }),
    licenseeContactIds: z.array(z.uuid()).min(1, 'Add at least one tenant').max(6),
    agreementType: z.enum(['leave_and_licence', 'commercial_lease', 'rental_agreement']).default('leave_and_licence'),
    startDate: isoDate,
    endDate: isoDate,
    rentPaiseMonthly: money.min(100, 'Enter the monthly rent'),
    depositPaise: money,
    lockInMonths: z.number().int().min(0).max(120).nullish(),
    noticePeriodDays: z.number().int().min(0).max(365).default(30),
    escalationPercent: z.number().min(0).max(50).nullish(),
    escalationEveryMonths: z.number().int().min(1).max(60).nullish(),
    rentDueDay: z.number().int().min(1).max(28).default(5),
    maintenanceBy: z.enum(['owner', 'tenant']).default('owner'),
    brokeragePaise: money.nullish(),
    agentUserId: z.uuid().nullish(),
    notes: z.string().max(2000).nullish(),
    activate: z.boolean().default(false),
  })
  .refine((v) => v.listingId || v.propertyId, { message: 'Pick a listing or property', path: ['listingId'] })
  .refine((v) => v.endDate > v.startDate, { message: 'End date must be after the start date', path: ['endDate'] });
export type CreateLeaseInput = z.input<typeof createLeaseInput>;

export const complianceInput = z.object({
  id: z.uuid(),
  registrationStatus: z.enum(['not_started', 'scheduled', 'registered', 'not_required']),
  registrationNumber: z.string().trim().max(60).nullish(),
  policeVerification: z.enum(['not_started', 'submitted', 'verified', 'not_required']),
  policeVerificationRef: z.string().trim().max(60).nullish(),
});

export const leaseStatusInput = z.object({
  id: z.uuid(),
  status: z.enum(['active', 'notice_period', 'terminated']),
  reason: z.string().max(500).nullish(),
});

export const renewalStatusInput = z.object({
  id: z.uuid(),
  renewalStatus: z.enum(['in_negotiation', 'not_renewing']),
  note: z.string().max(500).nullish(),
});

export const createRenewalInput = z.object({
  id: z.uuid(),
  months: z.number().int().min(1).max(60).default(11),
  increasePercent: z.number().min(0).max(50).nullish(),
  rentPaiseMonthly: money.nullish(),
  depositPaise: money.nullish(),
});

export const rentPaidInput = z.object({
  scheduleId: z.uuid(),
  amountPaise: money.min(1),
});
