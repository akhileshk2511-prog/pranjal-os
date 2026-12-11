import { z } from 'zod';
import { STRATEGIES } from './types';

const uuid = z.string().uuid();
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

export const conditionsInput = z.object({
  sourceIds: z.array(uuid).optional(),
  intents: z.array(z.enum(['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'])).optional(),
  microMarketIds: z.array(uuid).optional(),
  projectIds: z.array(uuid).optional(),
  budgetMinPaise: z.number().int().nonnegative().optional(),
  budgetMaxPaise: z.number().int().nonnegative().optional(),
  languages: z.array(z.string().min(2).max(20)).optional(),
  isNri: z.boolean().optional(),
  hours: z.object({ days: z.array(z.number().int().min(0).max(6)), from: hhmm, to: hhmm }).optional(),
  candidateFilter: z
    .object({ territory: z.boolean().optional(), language: z.boolean().optional(), skill: z.string().max(40).optional() })
    .optional(),
});

export const ruleInput = z
  .object({
    id: uuid.optional(),
    name: z.string().trim().min(1, 'Name the rule').max(120),
    isActive: z.boolean().default(true),
    conditions: conditionsInput,
    strategy: z.enum(STRATEGIES),
    targetUserId: uuid.nullable().optional(),
    targetTeamId: uuid.nullable().optional(),
    targetUserIds: z.array(uuid).default([]),
    weights: z.record(z.string(), z.number().int().min(1).max(10)).nullable().optional(),
    respectAvailability: z.boolean().default(true),
    stickiness: z.boolean().default(true),
    capPerUser: z.number().int().min(1).max(10000).nullable().optional(),
    fallbackUserId: uuid.nullable().optional(),
    slaMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  })
  .superRefine((r, ctx) => {
    if (r.strategy === 'specific_user' && !r.targetUserId) ctx.addIssue({ code: 'custom', path: ['targetUserId'], message: 'Pick a person' });
    if (r.strategy === 'team_queue' && !r.targetTeamId) ctx.addIssue({ code: 'custom', path: ['targetTeamId'], message: 'Pick a team' });
  });
export type RuleInput = z.input<typeof ruleInput>;

export const simulateInput = z.object({
  sourceId: uuid.nullable().optional(),
  intent: z.string().nullable().optional(),
  microMarketId: uuid.nullable().optional(),
  budgetPaise: z.number().int().nonnegative().nullable().optional(),
  language: z.string().nullable().optional(),
  isNri: z.boolean().optional(),
  /** ISO instant; defaults to now. */
  at: z.string().nullable().optional(),
  /** Draft rule to test before saving (replaces the saved rule with the same id, or is tried first). */
  draft: ruleInput.optional(),
});
export type SimulateInput = z.input<typeof simulateInput>;

export const defaultsInput = z.object({
  fallbackUserId: uuid.nullable(),
  slaMinutes: z.number().int().min(1).max(1440),
});
