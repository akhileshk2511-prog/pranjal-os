'use server';
// Pricing schemes and payment plans per project (F10.4, F10.5).
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { paymentPlanStages, paymentPlans, pricingSchemes } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { validatePlan } from '@/modules/payment-plans/schedule';

const paise = z.number().int().min(0).max(10_000_000_000_00);
const key = z.string().trim().regex(/^[a-z0-9_]{2,40}$/, 'Use lower case letters, digits and _');

export const saveScheme = action(
  {
    module: 'bookings',
    perm: 'edit',
    input: z.object({
      id: z.uuid().nullable().default(null),
      projectId: z.uuid(),
      name: z.string().trim().min(2).max(120),
      baseRatePaisePerSqft: paise.min(100),
      parkingPaise: paise.nullable().default(null),
      floorRiseRules: z.array(z.object({ fromFloor: z.number().int().min(0).max(150), paisePerSqftPerFloor: paise })).max(5).default([]),
      plcRules: z.array(z.object({ key, label: z.string().trim().min(2).max(60), paisePerSqft: paise.optional(), fixedPaise: paise.optional() })).max(12).default([]),
      otherCharges: z
        .array(z.object({ key, label: z.string().trim().min(2).max(60), fixedPaise: paise.optional(), percent: z.number().min(0).max(20).optional(), gstPercent: z.number().min(0).max(28).optional() }))
        .max(12)
        .default([]),
      isActive: z.boolean().default(true),
    }),
    audit: { action: 'update', entityType: 'pricing_schemes' },
  },
  async ({ tx, session, input, setAudit }) => {
    const { id, ...v } = input;
    if (id) {
      const [r] = await tx.update(pricingSchemes).set({ ...v, updatedAt: new Date(), updatedBy: session.userId }).where(and(eq(pricingSchemes.id, id), isNull(pricingSchemes.deletedAt))).returning({ id: pricingSchemes.id });
      if (!r) throw new ActionError('Scheme not found');
      setAudit({ summary: `Pricing scheme ${v.name} updated` });
      return r;
    }
    const [r] = await tx.insert(pricingSchemes).values({ ...v, organisationId: session.orgId, createdBy: session.userId }).returning({ id: pricingSchemes.id });
    setAudit({ summary: `Pricing scheme ${v.name} created` });
    return r!;
  },
);

export const savePaymentPlan = action(
  {
    module: 'bookings',
    perm: 'edit',
    input: z.object({
      projectId: z.uuid(),
      name: z.string().trim().min(2).max(120),
      kind: z.enum(['construction_linked', 'time_linked', 'subvention', 'down_payment', 'custom']),
      stages: z
        .array(
          z.object({
            name: z.string().trim().min(2).max(80),
            percent: z.number().gt(0).max(100),
            trigger: z.enum(['on_booking', 'on_agreement', 'days_after_booking', 'construction_milestone', 'on_possession']),
            daysOffset: z.number().int().min(0).max(3650).nullable().default(null),
            milestoneId: z.uuid().nullable().default(null),
          }),
        )
        .min(1)
        .max(30),
    }),
    audit: { action: 'create', entityType: 'payment_plans' },
  },
  async ({ tx, session, input, setAudit }) => {
    const err = validatePlan(input.stages);
    if (err) throw new ActionError(err);
    const bad = input.stages.find((s) => s.trigger === 'construction_milestone' && !s.milestoneId);
    if (bad) throw new ActionError(`Pick the construction milestone for "${bad.name}"`);
    const [p] = await tx.insert(paymentPlans).values({ organisationId: session.orgId, createdBy: session.userId, projectId: input.projectId, name: input.name, kind: input.kind }).returning({ id: paymentPlans.id });
    await tx.insert(paymentPlanStages).values(input.stages.map((s, i) => ({ ...s, organisationId: session.orgId, planId: p!.id, sequence: i + 1 })));
    setAudit({ summary: `Payment plan ${input.name} with ${input.stages.length} stages` });
    return p!;
  },
);

export const setPlanActive = action(
  { module: 'bookings', perm: 'edit', input: z.object({ id: z.uuid(), isActive: z.boolean() }), audit: { action: 'update', entityType: 'payment_plans' } },
  async ({ tx, input }) => {
    const [r] = await tx.update(paymentPlans).set({ isActive: input.isActive, updatedAt: new Date() }).where(eq(paymentPlans.id, input.id)).returning({ id: paymentPlans.id });
    if (!r) throw new ActionError('Plan not found');
    return r;
  },
);
