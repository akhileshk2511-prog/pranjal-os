// Deterministic routing evaluator. Pure: give it rules, candidates and lead facts, get a decision with reasons.
// The DB layer (queries.ts) loads everything in a few indexed queries; this runs in well under 1 ms.
import { formatINRCompact } from '@/lib/format';
import { inRuleHours } from './time';
import type { Candidate, Decision, LeadFacts, Rule, RuleConditions, RuleState } from './types';

export interface EvaluateInput {
  rules: Rule[];
  facts: LeadFacts;
  candidates: Candidate[];
  previousOwnerId: string | null;
  states: Record<string, RuleState>;
  /** Org level default owner when nothing else fits. */
  orgFallbackUserId: string | null;
  /** Org level default first-contact SLA in working minutes. */
  orgSlaMinutes: number;
  /** Labels for explanations (ids to names). */
  labels?: { microMarkets?: Record<string, string>; sources?: Record<string, string> };
}

function overlap(a: string[] | undefined, b: string[]): boolean {
  if (!a || a.length === 0) return true;
  return b.some((x) => a.includes(x));
}

/** Does the rule's WHEN clause fit this lead? Returns the reason it fails, or null when it fits. */
export function conditionMiss(c: RuleConditions, f: LeadFacts, labels: EvaluateInput['labels'] = {}): string | null {
  if (c.sourceIds?.length && !(f.sourceId && c.sourceIds.includes(f.sourceId))) {
    return `source is ${f.sourceName ?? 'unknown'}`;
  }
  if (c.campaignIds?.length && !(f.campaignId && c.campaignIds.includes(f.campaignId))) return 'campaign does not match';
  if (c.intents?.length && !(f.intent && c.intents.includes(f.intent))) return `requirement is ${f.intent ?? 'unknown'}`;
  if (c.microMarketIds?.length) {
    if (f.microMarketIds.length === 0) return 'no locality on the lead';
    if (!overlap(c.microMarketIds, f.microMarketIds)) {
      const names = f.microMarketIds.map((id) => labels.microMarkets?.[id] ?? 'another area').join(', ');
      return `locality is ${names}`;
    }
  }
  if (c.projectIds?.length && !overlap(c.projectIds, f.projectIds)) return 'project does not match';
  if (c.budgetMinPaise != null || c.budgetMaxPaise != null) {
    if (f.budgetPaise == null) return 'no budget on the lead';
    if (c.budgetMinPaise != null && f.budgetPaise < c.budgetMinPaise) return `budget ${formatINRCompact(f.budgetPaise)} is below the band`;
    if (c.budgetMaxPaise != null && f.budgetPaise > c.budgetMaxPaise) return `budget ${formatINRCompact(f.budgetPaise)} is above the band`;
  }
  if (c.languages?.length && !(f.language && c.languages.includes(f.language))) return `language is ${f.language ?? 'unknown'}`;
  if (c.isNri === true && !f.isNri) return 'lead is not NRI';
  if (c.isNri === false && f.isNri) return 'lead is NRI';
  if (c.hours && !inRuleHours(c.hours, f.at)) return 'outside the rule hours';
  return null;
}

function usable(c: Candidate | undefined, respectAvailability: boolean): c is Candidate {
  return !!c && c.isActive && (!respectAvailability || c.availability === 'available');
}

function poolFor(rule: Rule, all: Map<string, Candidate>, previousOwnerId: string | null): string[] {
  switch (rule.strategy) {
    case 'specific_user':
      return rule.targetUserId ? [rule.targetUserId] : [];
    case 'sticky_previous_owner':
      return previousOwnerId ? [previousOwnerId] : [];
    case 'team_queue':
      return rule.targetTeamId ? [...all.values()].filter((c) => c.teamIds.includes(rule.targetTeamId!)).map((c) => c.id) : [];
    default: {
      if (rule.targetUserIds.length) return [...rule.targetUserIds];
      if (rule.targetTeamId) return [...all.values()].filter((c) => c.teamIds.includes(rule.targetTeamId!)).map((c) => c.id);
      return [...all.values()].filter((c) => c.roleKey === 'agent').map((c) => c.id);
    }
  }
}

function leastLoaded(cands: Candidate[]): Candidate | undefined {
  return [...cands].sort(
    (a, b) =>
      a.openLeads - b.openLeads ||
      (a.lastAssignedAt ?? -1) - (b.lastAssignedAt ?? -1) ||
      a.name.localeCompare(b.name),
  )[0];
}

/** Round robin over a fixed sequence, starting at cursor, skipping people who cannot take the lead. */
function cycle(sequence: string[], eligible: Set<string>, cursor: number): { id: string; next: number } | null {
  const n = sequence.length;
  for (let i = 0; i < n; i++) {
    const idx = (cursor + i) % n;
    const id = sequence[idx]!;
    if (eligible.has(id)) return { id, next: (idx + 1) % n };
  }
  return null;
}

export function evaluate(input: EvaluateInput): Decision {
  const { rules, facts, candidates, previousOwnerId, states } = input;
  const all = new Map(candidates.map((c) => [c.id, c]));
  const explanation: string[] = [];
  const active = rules.filter((r) => r.isActive).sort((a, b) => a.priority - b.priority);
  const matched: Rule[] = [];

  for (const r of active) {
    const miss = conditionMiss(r.conditions, facts, input.labels);
    if (miss) {
      explanation.push(`Skipped "${r.name}": ${miss}.`);
      continue;
    }
    matched.push(r);
  }
  const first = matched[0];

  // Stickiness: a returning contact goes back to the previous owner while that person can take it.
  const sticky = first ? first.stickiness : true;
  const prev = previousOwnerId ? all.get(previousOwnerId) : undefined;
  if (sticky && previousOwnerId) {
    if (usable(prev, first?.respectAvailability ?? true)) {
      explanation.unshift(`Returning lead: kept with previous owner ${prev.name}.`);
      return decision(prev.id, first ?? null, 'sticky', explanation, null, input);
    }
    explanation.unshift(`Previous owner ${all.get(previousOwnerId)?.name ?? 'unknown'} is not available, so rules apply.`);
  }

  for (const r of matched) {
    const pool = poolFor(r, all, previousOwnerId);
    const filter = r.conditions.candidateFilter;
    const eligible = pool
      .map((id) => all.get(id))
      .filter((c): c is Candidate => usable(c, r.respectAvailability))
      .filter((c) => (r.capPerUser == null ? true : c.openLeads < r.capPerUser))
      .filter((c) => (!filter?.territory || facts.microMarketIds.length === 0 ? true : c.territoryIds.some((t) => facts.microMarketIds.includes(t))))
      .filter((c) => (!filter?.language || !facts.language ? true : c.languages.includes(facts.language)))
      .filter((c) => (!filter?.skill ? true : c.skills.includes(filter.skill)));

    if (eligible.length === 0) {
      const why = pool.length === 0 ? 'nobody is set as the target' : 'nobody in the target list is available or under their cap';
      explanation.push(`Matched "${r.name}" but ${why}.`);
      if (r.fallbackUserId && usable(all.get(r.fallbackUserId), false)) {
        const fb = all.get(r.fallbackUserId)!;
        explanation.push(`Rule fallback: ${fb.name}.`);
        return decision(fb.id, r, 'fallback', explanation, null, input);
      }
      continue;
    }

    const state = states[r.id] ?? { cursor: 0, lastAssignedUserId: null };
    const eligibleIds = new Set(eligible.map((c) => c.id));
    let pick: Candidate | undefined;
    let next: RuleState | null = null;

    if (r.strategy === 'round_robin') {
      const seq = [...pool].sort((a, b) => (all.get(a)?.name ?? a).localeCompare(all.get(b)?.name ?? b));
      const got = cycle(seq, eligibleIds, state.cursor);
      if (got) {
        pick = all.get(got.id);
        next = { cursor: got.next, lastAssignedUserId: got.id };
      }
    } else if (r.strategy === 'weighted') {
      const seq = [...pool]
        .sort((a, b) => (all.get(a)?.name ?? a).localeCompare(all.get(b)?.name ?? b))
        .flatMap((id) => Array.from({ length: Math.max(1, Math.min(10, Math.round(r.weights?.[id] ?? 1))) }, () => id));
      const got = cycle(seq, eligibleIds, state.cursor);
      if (got) {
        pick = all.get(got.id);
        next = { cursor: got.next, lastAssignedUserId: got.id };
      }
    } else if (r.strategy === 'least_loaded' || r.strategy === 'team_queue') {
      pick = leastLoaded(eligible);
    } else {
      pick = eligible[0];
    }

    if (pick) {
      const how =
        r.strategy === 'least_loaded' || r.strategy === 'team_queue'
          ? ` (${pick.openLeads} open leads, the fewest)`
          : r.strategy === 'round_robin' || r.strategy === 'weighted'
            ? ' (next in turn)'
            : '';
      explanation.push(`Matched "${r.name}": assigned to ${pick.name}${how}.`);
      return decision(pick.id, r, 'rule', explanation, next, input);
    }
  }

  // Nothing matched or nobody was free: org fallback, then least loaded available agent, else orphan.
  const orgFb = input.orgFallbackUserId ? all.get(input.orgFallbackUserId) : undefined;
  if (usable(orgFb, false)) {
    explanation.push(`No rule assigned it: default owner ${orgFb.name}.`);
    return decision(orgFb.id, first ?? null, 'fallback', explanation, null, input);
  }
  const agents = candidates.filter((c) => c.roleKey === 'agent' && usable(c, true));
  const ll = leastLoaded(agents);
  if (ll) {
    explanation.push(`No rule assigned it: least loaded available agent ${ll.name}.`);
    return decision(ll.id, first ?? null, 'fallback', explanation, null, input);
  }
  explanation.push('Nobody is available: this lead is an orphan until someone picks it up.');
  return decision(null, first ?? null, 'fallback', explanation, null, input);
}

function decision(
  userId: string | null,
  rule: Rule | null,
  reason: Decision['reason'],
  explanation: string[],
  nextState: RuleState | null,
  input: EvaluateInput,
): Decision {
  return {
    userId,
    ruleId: rule?.id ?? null,
    ruleName: rule?.name ?? null,
    reason,
    strategy: rule?.strategy ?? null,
    explanation,
    nextState,
    slaMinutes: rule?.slaMinutes ?? input.orgSlaMinutes,
    escalation: rule?.escalation?.length ? rule.escalation : DEFAULT_ESCALATION,
  };
}

/** Three step ladder from the research: remind the owner, alert the manager, then reassign and send a holding WhatsApp. */
export const DEFAULT_ESCALATION: Decision['escalation'] = [
  { step: 1, afterMinutes: 0, action: 'notify_owner' },
  { step: 2, afterMinutes: 5, action: 'notify_manager' },
  { step: 3, afterMinutes: 10, action: 'reassign' },
  { step: 4, afterMinutes: 10, action: 'send_whatsapp' },
];

/** One line sentence for a rule, used in lists and the simulator. */
export function describeRule(
  r: Pick<Rule, 'conditions' | 'strategy' | 'targetUserId' | 'targetTeamId' | 'targetUserIds'>,
  names: { sources: Record<string, string>; microMarkets: Record<string, string>; users: Record<string, string>; teams: Record<string, string> },
): string {
  const c = r.conditions;
  const list = (ids: string[] | undefined, map: Record<string, string>) => (ids ?? []).map((i) => map[i] ?? 'unknown').join(' or ');
  const parts: string[] = [];
  parts.push(c.sourceIds?.length ? `When a lead comes from ${list(c.sourceIds, names.sources)}` : 'When a lead comes from any source');
  if (c.intents?.length) parts.push(`to ${c.intents.join(' or ')}`);
  if (c.microMarketIds?.length) parts.push(`in ${list(c.microMarketIds, names.microMarkets)}`);
  const extra: string[] = [];
  if (c.budgetMinPaise != null || c.budgetMaxPaise != null) {
    extra.push(
      `budget ${c.budgetMinPaise != null ? formatINRCompact(c.budgetMinPaise) : 'any'} to ${c.budgetMaxPaise != null ? formatINRCompact(c.budgetMaxPaise) : 'any'}`,
    );
  }
  if (c.languages?.length) extra.push(`speaking ${c.languages.join(' or ')}`);
  if (c.isNri) extra.push('NRI');
  if (extra.length) parts.push(`with ${extra.join(', ')}`);
  if (c.hours) parts.push(`between ${c.hours.from} and ${c.hours.to}`);
  let who: string;
  if (r.strategy === 'specific_user') who = r.targetUserId ? names.users[r.targetUserId] ?? 'a person' : 'nobody yet';
  else if (r.strategy === 'team_queue') who = r.targetTeamId ? `the ${names.teams[r.targetTeamId] ?? 'team'} team` : 'a team';
  else if (r.strategy === 'sticky_previous_owner') who = 'the previous owner';
  else {
    const target = r.targetUserIds.length
      ? list(r.targetUserIds, names.users)
      : r.targetTeamId
        ? `the ${names.teams[r.targetTeamId] ?? ''} team`
        : 'all agents';
    who = `${target}, ${r.strategy === 'least_loaded' ? 'fewest open leads first' : r.strategy === 'weighted' ? 'weighted turns' : 'taking turns'}`;
  }
  return `${parts.join(' ')}, assign to ${who}.`;
}
