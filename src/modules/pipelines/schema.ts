// Zod inputs for pipeline actions (shared by client forms and server).
import { z } from 'zod';
import { REQUIRED_FIELD_KEYS, type RequiredFieldKey } from './fields';

const uuid = z.string().uuid();
const paise = z.number().int().positive().max(1e14);

/** Values the user fills in the "this stage needs" dialog, applied in the same transaction as the move. */
export const stageFieldsPatch = z
  .object({
    budgetMaxPaise: paise.nullish(),
    rentMaxPaise: paise.nullish(),
    microMarketIds: z.array(uuid).max(30).optional(),
    bhkMin: z.number().min(0).max(20).nullish(),
    bhkMax: z.number().min(0).max(20).nullish(),
    nextFollowUpAt: z.string().datetime({ offset: true }).nullish(),
    moveInBy: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
    possession: z.enum(['immediate', 'within_3m', 'within_6m', 'within_1y', 'beyond_1y', 'flexible']).nullish(),
    financing: z.enum(['home_loan', 'cash', 'mixed', 'undecided']).nullish(),
    ownerUserId: uuid.nullish(),
    tokenAmountPaise: paise.nullish(),
    dealValuePaise: paise.nullish(),
  })
  .strict();
export type StageFieldsPatch = z.infer<typeof stageFieldsPatch>;

export const changeStageInput = z.object({
  leadId: uuid,
  toStageId: uuid,
  lostReasonId: uuid.nullish(),
  note: z.string().trim().max(2000).nullish(),
  fields: stageFieldsPatch.optional(),
  /** Board sends the card version it saw; a newer server version still moves, but the client is told. */
  expectedVersion: z.number().int().positive().optional(),
  /** True when this move is an Undo of the user's own move: required fields are not re-checked. */
  undo: z.boolean().optional(),
});
export type ChangeStageInput = z.infer<typeof changeStageInput>;

const requiredKey = z.enum(REQUIRED_FIELD_KEYS as [RequiredFieldKey, ...RequiredFieldKey[]]);

export const stageEditInput = z.object({
  id: uuid.optional(),
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,40}$/, 'Use lowercase letters, numbers and _').optional(),
  name: z.string().trim().min(1, 'Name the stage').max(60),
  category: z.enum(['open', 'won', 'lost']),
  probability: z.number().int().min(0).max(100),
  color: z.string().trim().max(20).nullish(),
  requiredFields: z.array(requiredKey).max(10),
  slaMinutes: z.number().int().min(1).max(60 * 24 * 30).nullish(),
  isActive: z.boolean(),
});

export const savePipelineInput = z
  .object({
    id: uuid.optional(),
    name: z.string().trim().min(1, 'Name the pipeline').max(60),
    dealType: z.enum(['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale']),
    revivalRules: z.object({ reopenOnEnquiry: z.boolean(), dormantAfterDays: z.number().int().min(0).max(365).nullish() }),
    /** In display order. Stages missing from the list (that have an id) are archived if no lead sits in them. */
    stages: z.array(stageEditInput).min(2).max(20),
  })
  .superRefine((v, ctx) => {
    const won = v.stages.filter((s) => s.category === 'won' && s.isActive).length;
    const lost = v.stages.filter((s) => s.category === 'lost' && s.isActive).length;
    const open = v.stages.filter((s) => s.category === 'open' && s.isActive).length;
    if (open < 1) ctx.addIssue({ code: 'custom', path: ['stages'], message: 'Keep at least one open stage' });
    if (won !== 1) ctx.addIssue({ code: 'custom', path: ['stages'], message: 'Keep exactly one won stage' });
    if (lost !== 1) ctx.addIssue({ code: 'custom', path: ['stages'], message: 'Keep exactly one lost stage' });
    const names = new Set<string>();
    v.stages.forEach((s, i) => {
      const k = s.name.toLowerCase();
      if (names.has(k)) ctx.addIssue({ code: 'custom', path: ['stages', i, 'name'], message: 'Two stages have this name' });
      names.add(k);
    });
  });
export type SavePipelineInput = z.infer<typeof savePipelineInput>;

export const lostReasonsInput = z.object({
  reasons: z
    .array(
      z.object({
        id: uuid.optional(),
        name: z.string().trim().min(1).max(80),
        dealTypes: z.array(z.enum(['rental', 'resale', 'new_project', 'commercial_lease', 'commercial_sale'])).max(5),
        isActive: z.boolean(),
      }),
    )
    .min(1)
    .max(40),
});

export const rescheduleInput = z.object({
  kind: z.enum(['task', 'visit', 'follow_up']),
  id: uuid,
  start: z.string().datetime({ offset: true }),
});
