// Pure workflow model: node configs, graph validation, condition evaluation, waits and trigger matching.
// No database or server imports, so the canvas (client) and the runner (worker) share the same rules.
import type { WorkflowGraph } from '@/db/schema/automation';

export type { WorkflowGraph };
export type WorkflowNode = WorkflowGraph['nodes'][number];
export type NodeKind = WorkflowNode['kind'];

export const TRIGGERS = [
  'lead_created', 'stage_changed', 'visit_scheduled', 'visit_completed', 'visit_missed', 'no_activity',
  'listing_price_dropped', 'listing_matches_requirement', 'lease_expiring', 'birthday', 'anniversary',
  'form_submitted', 'deal_won', 'payment_due', 'manual', 'schedule',
] as const;
export type WorkflowTrigger = (typeof TRIGGERS)[number];

export const TRIGGER_LABEL: Record<WorkflowTrigger, string> = {
  lead_created: 'A new lead comes in',
  stage_changed: 'A lead moves stage',
  visit_scheduled: 'A site visit is booked',
  visit_completed: 'A site visit is done',
  visit_missed: 'A site visit is missed',
  no_activity: 'A lead goes quiet',
  listing_price_dropped: 'A listing price drops',
  listing_matches_requirement: 'A new listing matches',
  lease_expiring: 'A lease is about to expire',
  birthday: 'Contact birthday',
  anniversary: 'Deal anniversary',
  form_submitted: 'A form is submitted',
  deal_won: 'A deal is won',
  payment_due: 'A payment falls due',
  manual: 'Started by hand or for a segment',
  schedule: 'On a schedule',
};

export const ACTION_TYPES = ['send_template', 'create_task', 'assign', 'update_field', 'webhook'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export const ACTION_LABEL: Record<ActionType, string> = {
  send_template: 'Send a template',
  create_task: 'Create a task',
  assign: 'Assign the lead',
  update_field: 'Update a field',
  webhook: 'Call a webhook',
};

/** Lead fields a condition can test and an update can set. */
export const CONDITION_FIELDS = {
  'lead.status': { label: 'Lead status', kind: 'enum', options: ['new', 'open', 'won', 'lost', 'junk', 'dormant'] },
  'lead.temperature': { label: 'Temperature', kind: 'enum', options: ['hot', 'warm', 'cold'] },
  'lead.intent': { label: 'Intent', kind: 'enum', options: ['buy', 'rent', 'lease', 'invest', 'sell', 'let_out'] },
  'lead.score': { label: 'Lead score', kind: 'number' },
  'lead.isNri': { label: 'NRI', kind: 'boolean' },
  'lead.visitsCount': { label: 'Visits done', kind: 'number' },
  'lead.daysSinceActivity': { label: 'Days since last activity', kind: 'number' },
  'lead.hasOwner': { label: 'Has an owner', kind: 'boolean' },
  'contact.hasEmail': { label: 'Has an email', kind: 'boolean' },
  'contact.hasWhatsapp': { label: 'Has WhatsApp', kind: 'boolean' },
} as const;
export type ConditionField = keyof typeof CONDITION_FIELDS;
export type ConditionOp = 'eq' | 'neq' | 'gt' | 'lt' | 'in' | 'is_true' | 'is_false';
export const OP_LABEL: Record<ConditionOp, string> = { eq: 'is', neq: 'is not', gt: 'is more than', lt: 'is less than', in: 'is one of', is_true: 'is yes', is_false: 'is no' };

export const UPDATE_FIELDS = {
  temperature: { label: 'Temperature', options: ['hot', 'warm', 'cold'] },
  status: { label: 'Status', options: ['open', 'dormant', 'junk'] },
} as const;
export type UpdateField = keyof typeof UPDATE_FIELDS;

export interface TriggerConfig { stageId?: string; segmentId?: string; [k: string]: unknown }
export interface WaitConfig { amount: number; unit: 'minutes' | 'hours' | 'days' }
export interface ConditionConfig { field: ConditionField; op: ConditionOp; value?: string | number | string[] }
export interface BranchConfig { percentA: number }
export type ActionConfig =
  | { type: 'send_template'; channel: 'whatsapp' | 'sms' | 'email'; templateId: string }
  | { type: 'create_task'; title: string; taskType: 'callback' | 'follow_up' | 'meeting' | 'site_visit' | 'document' | 'custom'; dueInHours: number; assignTo: 'owner' | string }
  | { type: 'assign'; userId: string }
  | { type: 'update_field'; field: UpdateField; value: string }
  | { type: 'webhook'; url: string };

export type Facts = Partial<Record<ConditionField, string | number | boolean | null>>;

const UNIT_SECONDS = { minutes: 60, hours: 3600, days: 86_400 } as const;
export const MAX_WAIT_DAYS = 90;

export function waitSeconds(c: Partial<WaitConfig> | undefined): number {
  const amount = Math.max(0, Math.floor(Number(c?.amount ?? 0)));
  const unit = c?.unit && c.unit in UNIT_SECONDS ? c.unit : 'hours';
  return Math.min(amount * UNIT_SECONDS[unit], MAX_WAIT_DAYS * 86_400);
}

export function describeWait(c: Partial<WaitConfig> | undefined): string {
  const amount = Math.max(0, Math.floor(Number(c?.amount ?? 0)));
  const unit = c?.unit ?? 'hours';
  if (!amount) return 'Wait (not set)';
  const one = unit.slice(0, -1);
  return `Wait ${amount} ${amount === 1 ? one : unit}`;
}

export function evaluateCondition(c: Partial<ConditionConfig> | undefined, facts: Facts): boolean {
  if (!c?.field || !c.op) return false;
  const v = facts[c.field];
  switch (c.op) {
    case 'is_true':
      return v === true;
    case 'is_false':
      return v === false || v === null || v === undefined;
    case 'eq':
      return v !== null && v !== undefined && String(v) === String(c.value);
    case 'neq':
      return String(v ?? '') !== String(c.value ?? '');
    case 'gt':
      return typeof v === 'number' && v > Number(c.value);
    case 'lt':
      return typeof v === 'number' && v < Number(c.value);
    case 'in': {
      const list = Array.isArray(c.value) ? c.value : String(c.value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      return v !== null && v !== undefined && list.includes(String(v));
    }
    default:
      return false;
  }
}

export function describeCondition(c: Partial<ConditionConfig> | undefined): string {
  if (!c?.field || !c.op) return 'Condition (not set)';
  const f = CONDITION_FIELDS[c.field]?.label ?? c.field;
  if (c.op === 'is_true' || c.op === 'is_false') return `${f} ${OP_LABEL[c.op]}`;
  const val = Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? '');
  return `${f} ${OP_LABEL[c.op]} ${val}`;
}

/** Deterministic A/B split so a retried step never flips its branch. */
export function branchSide(runId: string, c: Partial<BranchConfig> | undefined): 'a' | 'b' {
  const pct = Math.min(100, Math.max(0, Math.round(Number(c?.percentA ?? 50))));
  let h = 2166136261;
  for (let i = 0; i < runId.length; i++) h = Math.imul(h ^ runId.charCodeAt(i), 16777619) >>> 0;
  return h % 100 < pct ? 'a' : 'b';
}

/** Event data must match every key the trigger config sets (segmentId is checked by the runner). */
export function triggerMatches(config: TriggerConfig | undefined, data: Record<string, unknown> | undefined): boolean {
  for (const [k, want] of Object.entries(config ?? {})) {
    if (k === 'segmentId' || want === undefined || want === null || want === '') continue;
    if (String(data?.[k] ?? '') !== String(want)) return false;
  }
  return true;
}

export function outgoing(g: WorkflowGraph, nodeId: string): WorkflowGraph['edges'] {
  return g.edges.filter((e) => e.from === nodeId);
}

/** Next node after `nodeId`; `label` picks the yes/no or a/b edge. Null means the run is finished. */
export function nextNodeId(g: WorkflowGraph, nodeId: string, label?: string): string | null {
  const out = outgoing(g, nodeId);
  const e = label ? out.find((x) => x.label === label) : out.find((x) => !x.label) ?? out[0];
  return e?.to ?? null;
}

export function triggerNode(g: WorkflowGraph): WorkflowNode | undefined {
  return g.nodes.find((n) => n.kind === 'trigger');
}

export interface GraphIssue { nodeId?: string; message: string }

/** Problems that stop a workflow from being switched on. An empty list means it can run. */
export function validateGraph(g: WorkflowGraph): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const ids = new Set(g.nodes.map((n) => n.id));
  const triggers = g.nodes.filter((n) => n.kind === 'trigger');
  if (triggers.length !== 1) issues.push({ message: 'A workflow needs exactly one trigger' });
  if (g.nodes.length > 60) issues.push({ message: 'Keep a workflow under 60 steps' });
  for (const e of g.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) issues.push({ message: 'A connection points at a step that no longer exists' });
    if (e.to === triggers[0]?.id) issues.push({ nodeId: e.to, message: 'Nothing can lead back into the trigger' });
  }
  for (const n of g.nodes) {
    const out = outgoing(g, n.id);
    const c = n.config as Record<string, unknown>;
    if (n.kind === 'trigger' && !out.length) issues.push({ nodeId: n.id, message: 'Connect the trigger to a first step' });
    if (n.kind === 'condition') {
      if (!c.field || !c.op) issues.push({ nodeId: n.id, message: 'Pick what the condition checks' });
      if (!out.some((e) => e.label === 'yes') && !out.some((e) => e.label === 'no')) issues.push({ nodeId: n.id, message: 'Connect the yes or no side of the condition' });
    }
    if (n.kind === 'branch' && !out.length) issues.push({ nodeId: n.id, message: 'Connect at least one side of the split' });
    if (n.kind === 'wait' && waitSeconds(c as Partial<WaitConfig>) <= 0) issues.push({ nodeId: n.id, message: 'Set how long to wait' });
    if (n.kind === 'action') {
      const msg = actionIssue(c as Partial<ActionConfig>);
      if (msg) issues.push({ nodeId: n.id, message: msg });
    }
    if (n.kind === 'ai') issues.push({ nodeId: n.id, message: 'AI steps arrive with the AI layer' });
  }
  // Loops must pass through a wait, or a run could spin forever.
  const cycle = findCycleWithoutWait(g);
  if (cycle) issues.push({ nodeId: cycle, message: 'A loop needs a wait step in it' });
  // Steps nothing leads to.
  if (triggers[0]) {
    const seen = new Set<string>([triggers[0].id]);
    const stack = [triggers[0].id];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of outgoing(g, id)) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        stack.push(e.to);
      }
    }
    for (const n of g.nodes) if (!seen.has(n.id)) issues.push({ nodeId: n.id, message: 'This step is not connected to the trigger' });
  }
  return issues;
}

export function actionIssue(c: Partial<ActionConfig> | undefined): string | null {
  switch (c?.type) {
    case 'send_template':
      return c.templateId ? null : 'Pick a template to send';
    case 'create_task':
      return c.title?.trim() ? null : 'Give the task a title';
    case 'assign':
      return c.userId ? null : 'Pick who gets the lead';
    case 'update_field':
      return c.field && c.value ? null : 'Pick the field and its new value';
    case 'webhook':
      return c.url && /^https:\/\//.test(c.url) ? null : 'Webhook URLs must start with https://';
    default:
      return 'Pick what this action does';
  }
}

function findCycleWithoutWait(g: WorkflowGraph): string | null {
  const kind = new Map(g.nodes.map((n) => [n.id, n.kind]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): string | null => {
    if (kind.get(id) === 'wait') return null; // a wait breaks any loop through it
    state.set(id, 1);
    for (const e of outgoing(g, id)) {
      const s = state.get(e.to);
      if (s === 1) return e.to;
      if (!s) {
        const r = visit(e.to);
        if (r) return r;
      }
    }
    state.set(id, 2);
    return null;
  };
  for (const n of g.nodes) if (!state.get(n.id)) {
    const r = visit(n.id);
    if (r) return r;
  }
  return null;
}

export function describeNode(n: Pick<WorkflowNode, 'kind' | 'config'>, names: { templates?: Record<string, string>; users?: Record<string, string> } = {}): string {
  const c = n.config as Record<string, unknown>;
  switch (n.kind) {
    case 'trigger':
      return TRIGGER_LABEL[(c.event as WorkflowTrigger) ?? 'manual'] ?? 'Trigger';
    case 'wait':
      return describeWait(c as Partial<WaitConfig>);
    case 'condition':
      return describeCondition(c as Partial<ConditionConfig>);
    case 'branch':
      return `Split ${Math.round(Number(c.percentA ?? 50))} / ${100 - Math.round(Number(c.percentA ?? 50))}`;
    case 'action': {
      const a = c as Partial<ActionConfig>;
      if (a.type === 'send_template') return `Send ${names.templates?.[a.templateId ?? ''] ?? 'a template'} on ${a.channel === 'sms' ? 'SMS' : a.channel === 'email' ? 'email' : 'WhatsApp'}`;
      if (a.type === 'create_task') return `Task: ${a.title ?? ''}`.trim();
      if (a.type === 'assign') return `Assign to ${names.users?.[a.userId ?? ''] ?? 'someone'}`;
      if (a.type === 'update_field') return `Set ${UPDATE_FIELDS[a.field as UpdateField]?.label.toLowerCase() ?? 'field'} to ${a.value ?? ''}`;
      if (a.type === 'webhook') return 'Call a webhook';
      return 'Action (not set)';
    }
    default:
      return 'AI step';
  }
}

export function newGraph(trigger: WorkflowTrigger): WorkflowGraph {
  return { nodes: [{ id: 'trigger', kind: 'trigger', config: { event: trigger }, position: { x: 0, y: 0 } }], edges: [] };
}
