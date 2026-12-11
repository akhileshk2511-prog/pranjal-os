// Pure pipeline logic: stage move validation and board maths. Unit tested, no DB.
import { missingFields, type LeadFieldSnapshot, type RequiredFieldDef } from './fields';

export type StageCategory = 'open' | 'won' | 'lost';
export type LeadStatus = 'new' | 'open' | 'won' | 'lost' | 'junk' | 'dormant';

export interface StageLite {
  id: string;
  key: string;
  name: string;
  pipelineId: string;
  category: StageCategory;
  position: number;
  requiredFields: string[];
  isActive: boolean;
}

export type MoveCheck =
  | { ok: true; noop: boolean }
  | { ok: false; code: 'other_pipeline' | 'inactive_stage' | 'needs_fields' | 'needs_lost_reason'; message: string; missing?: RequiredFieldDef[] };

/** Decides whether a lead may move to `to`. Lost needs a reason; required fields must be set (after the patch). */
export function checkMove(args: {
  fromStageId: string;
  to: StageLite;
  leadPipelineId: string;
  lead: LeadFieldSnapshot;
  lostReasonId?: string | null;
}): MoveCheck {
  const { to } = args;
  if (to.pipelineId !== args.leadPipelineId) return { ok: false, code: 'other_pipeline', message: 'That stage belongs to a different pipeline' };
  if (args.fromStageId === to.id) return { ok: true, noop: true };
  if (!to.isActive) return { ok: false, code: 'inactive_stage', message: `${to.name} is switched off` };
  if (to.category === 'lost' && !args.lostReasonId) return { ok: false, code: 'needs_lost_reason', message: 'Pick a reason before marking this lead lost' };
  const missing = missingFields(to.requiredFields, args.lead);
  if (missing.length) {
    return { ok: false, code: 'needs_fields', message: `${to.name} needs: ${missing.map((m) => m.label.toLowerCase()).join(', ')}`, missing };
  }
  return { ok: true, noop: false };
}

/** Lead status that follows from the stage it sits in. */
export function statusForStage(stage: Pick<StageLite, 'category' | 'key'>, current: LeadStatus): LeadStatus {
  if (stage.category === 'won') return 'won';
  if (stage.category === 'lost') return 'lost';
  if (stage.key === 'new') return current === 'junk' || current === 'dormant' ? current : 'new';
  return 'open';
}

/** Value used for column sums: sale budget, else monthly rent. Paise. */
export function leadValuePaise(l: { budgetMaxPaise?: number | null; rentMaxPaise?: number | null; customFields?: Record<string, unknown> | null }): number {
  const deal = l.customFields?.dealValuePaise;
  if (typeof deal === 'number' && deal > 0) return deal;
  return l.budgetMaxPaise ?? l.rentMaxPaise ?? 0;
}

export function daysBetween(from: Date | string, to: Date = new Date()): number {
  const ms = to.getTime() - new Date(from).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/** Weighted forecast: value x stage probability. */
export function weightedValue(valuePaise: number, probability: number): number {
  return Math.round((valuePaise * Math.max(0, Math.min(100, probability))) / 100);
}

/** Stage colours are stored as a token (slate, blue, violet, amber, green, red) or a hex value. Returns hex. */
const STAGE_COLOURS: Record<string, string> = {
  slate: '#64748b', blue: '#2563eb', violet: '#7c3aed', amber: '#d97706', green: '#16a34a', red: '#dc2626', teal: '#0d9488', pink: '#db2777',
};
export function stageColor(c: string | null | undefined): string {
  if (!c) return '#94a3b8';
  if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
  return STAGE_COLOURS[c] ?? '#94a3b8';
}
