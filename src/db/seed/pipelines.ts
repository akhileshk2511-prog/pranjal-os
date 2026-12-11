// M4 seed: default pipelines per deal type, their stages and lost reasons. Idempotent per organisation.
// Stage names follow PRD open question 12 defaults; Pranjal can rename them in Settings > Pipelines.
import { and, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { RequiredFieldKey } from '@/modules/pipelines/fields';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { pipelines, stages, lostReasons } = schema;

type DealType = 'rental' | 'resale' | 'new_project' | 'commercial_lease';
interface StageSeed {
  key: string;
  name: string;
  category?: 'open' | 'won' | 'lost';
  probability: number;
  color: string;
  required?: RequiredFieldKey[];
  slaMinutes?: number;
}

const QUALIFY: RequiredFieldKey[] = ['budget', 'localities', 'bhk'];

const RENTAL: StageSeed[] = [
  { key: 'new', name: 'New', probability: 5, color: 'slate', slaMinutes: 15 },
  { key: 'contacted', name: 'Contacted', probability: 10, color: 'blue' },
  { key: 'qualified', name: 'Qualified', probability: 25, color: 'blue', required: QUALIFY },
  { key: 'visit_scheduled', name: 'Site visit scheduled', probability: 40, color: 'violet', required: ['next_follow_up'] },
  { key: 'visit_done', name: 'Site visit done', probability: 55, color: 'violet' },
  { key: 'negotiation', name: 'Negotiation', probability: 70, color: 'amber', required: ['move_in_or_possession'] },
  { key: 'token', name: 'Token', probability: 85, color: 'amber', required: ['token_amount'] },
  { key: 'agreement', name: 'Agreement', probability: 95, color: 'green', required: ['deal_value'] },
  { key: 'won', name: 'Closed', category: 'won', probability: 100, color: 'green' },
  { key: 'lost', name: 'Lost', category: 'lost', probability: 0, color: 'red' },
];

const RESALE: StageSeed[] = [
  { key: 'new', name: 'New', probability: 5, color: 'slate', slaMinutes: 15 },
  { key: 'contacted', name: 'Contacted', probability: 10, color: 'blue' },
  { key: 'qualified', name: 'Qualified', probability: 20, color: 'blue', required: QUALIFY },
  { key: 'visit_scheduled', name: 'Site visit scheduled', probability: 35, color: 'violet', required: ['next_follow_up'] },
  { key: 'visit_done', name: 'Site visit done', probability: 50, color: 'violet' },
  { key: 'negotiation', name: 'Negotiation', probability: 65, color: 'amber', required: ['financing'] },
  { key: 'token', name: 'Token', probability: 80, color: 'amber', required: ['token_amount'] },
  { key: 'agreement', name: 'Agreement', probability: 95, color: 'green', required: ['deal_value'] },
  { key: 'won', name: 'Registered', category: 'won', probability: 100, color: 'green' },
  { key: 'lost', name: 'Lost', category: 'lost', probability: 0, color: 'red' },
];

const NEW_PROJECT: StageSeed[] = [
  { key: 'new', name: 'New', probability: 5, color: 'slate', slaMinutes: 15 },
  { key: 'contacted', name: 'Contacted', probability: 10, color: 'blue' },
  { key: 'qualified', name: 'Qualified', probability: 20, color: 'blue', required: ['budget', 'localities'] },
  { key: 'visit_scheduled', name: 'Site visit scheduled', probability: 35, color: 'violet', required: ['next_follow_up'] },
  { key: 'visit_done', name: 'Site visit done', probability: 50, color: 'violet' },
  { key: 'negotiation', name: 'EOI and negotiation', probability: 65, color: 'amber', required: ['financing'] },
  { key: 'token', name: 'Booking token', probability: 80, color: 'amber', required: ['token_amount'] },
  { key: 'agreement', name: 'Agreement', probability: 95, color: 'green', required: ['deal_value'] },
  { key: 'won', name: 'Booked', category: 'won', probability: 100, color: 'green' },
  { key: 'lost', name: 'Lost', category: 'lost', probability: 0, color: 'red' },
];

const COMMERCIAL: StageSeed[] = [
  { key: 'new', name: 'New', probability: 5, color: 'slate', slaMinutes: 30 },
  { key: 'contacted', name: 'Contacted', probability: 10, color: 'blue' },
  { key: 'qualified', name: 'Qualified', probability: 25, color: 'blue', required: ['budget', 'localities'] },
  { key: 'visit_scheduled', name: 'Site visit scheduled', probability: 40, color: 'violet', required: ['next_follow_up'] },
  { key: 'visit_done', name: 'Site visit done', probability: 55, color: 'violet' },
  { key: 'negotiation', name: 'Term sheet', probability: 70, color: 'amber', required: ['move_in_or_possession'] },
  { key: 'token', name: 'Token', probability: 85, color: 'amber', required: ['token_amount'] },
  { key: 'agreement', name: 'Lease agreement', probability: 95, color: 'green', required: ['deal_value'] },
  { key: 'won', name: 'Closed', category: 'won', probability: 100, color: 'green' },
  { key: 'lost', name: 'Lost', category: 'lost', probability: 0, color: 'red' },
];

export const DEFAULT_PIPELINES: { dealType: DealType; name: string; stages: StageSeed[] }[] = [
  { dealType: 'rental', name: 'Rental', stages: RENTAL },
  { dealType: 'resale', name: 'Resale', stages: RESALE },
  { dealType: 'new_project', name: 'New project', stages: NEW_PROJECT },
  { dealType: 'commercial_lease', name: 'Commercial lease', stages: COMMERCIAL },
];

const ALL: DealType[] = ['rental', 'resale', 'new_project', 'commercial_lease'];
export const DEFAULT_LOST_REASONS: { name: string; dealTypes: DealType[] }[] = [
  { name: 'Budget mismatch', dealTypes: [] },
  { name: 'Rented or bought elsewhere', dealTypes: [] },
  { name: 'Went with another broker', dealTypes: [] },
  { name: 'Not responding', dealTypes: [] },
  { name: 'Requirement on hold', dealTypes: [] },
  { name: 'Location mismatch', dealTypes: [] },
  { name: 'Owner or landlord backed out', dealTypes: ['rental', 'resale', 'commercial_lease'] },
  { name: 'Loan not approved', dealTypes: ['resale', 'new_project'] },
  { name: 'Possession timeline too far', dealTypes: ['new_project'] },
  { name: 'Duplicate or junk', dealTypes: [] },
  { name: 'Other', dealTypes: [] },
];
void ALL;

export interface PipelineSeedResult {
  pipelines: Record<DealType, { id: string; stageIds: Record<string, string> }>;
  lostReasonIds: string[];
}

/** Creates the four default pipelines (or tops up missing stages) and the lost reasons. Safe to call twice. */
export async function seedPipelines(db: SeedDb, orgId: string): Promise<PipelineSeedResult> {
  const out = {} as PipelineSeedResult['pipelines'];
  for (const [i, p] of DEFAULT_PIPELINES.entries()) {
    let [row] = await db
      .select({ id: pipelines.id })
      .from(pipelines)
      .where(and(eq(pipelines.organisationId, orgId), eq(pipelines.dealType, p.dealType)))
      .limit(1);
    if (!row) {
      [row] = await db
        .insert(pipelines)
        .values({ organisationId: orgId, name: p.name, dealType: p.dealType, isDefault: true, position: i, revivalRules: { reopenOnEnquiry: true, dormantAfterDays: 60 } })
        .returning({ id: pipelines.id });
    }
    const pipelineId = row!.id;
    const existing = await db.select({ id: stages.id, key: stages.key }).from(stages).where(eq(stages.pipelineId, pipelineId));
    const have = new Map(existing.map((s) => [s.key, s.id]));
    const missing = p.stages.filter((s) => !have.has(s.key));
    if (missing.length) {
      const inserted = await db
        .insert(stages)
        .values(
          missing.map((s) => ({
            organisationId: orgId,
            pipelineId,
            key: s.key,
            name: s.name,
            category: s.category ?? ('open' as const),
            position: p.stages.indexOf(s),
            probability: s.probability,
            color: s.color,
            requiredFields: s.required ?? [],
            slaMinutes: s.slaMinutes ?? null,
          })),
        )
        .returning({ id: stages.id, key: stages.key });
      for (const s of inserted) have.set(s.key, s.id);
    }
    out[p.dealType] = { id: pipelineId, stageIds: Object.fromEntries(have) };
  }
  const reasons = await db.select({ id: lostReasons.id, name: lostReasons.name }).from(lostReasons).where(eq(lostReasons.organisationId, orgId));
  const haveReason = new Set(reasons.map((r) => r.name));
  const toAdd = DEFAULT_LOST_REASONS.filter((r) => !haveReason.has(r.name));
  const added = toAdd.length
    ? await db
        .insert(lostReasons)
        .values(toAdd.map((r) => ({ organisationId: orgId, name: r.name, dealTypes: r.dealTypes, position: DEFAULT_LOST_REASONS.indexOf(r) })))
        .returning({ id: lostReasons.id })
    : [];
  return { pipelines: out, lostReasonIds: [...reasons.map((r) => r.id), ...added.map((r) => r.id)] };
}
