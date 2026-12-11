// Routing rule model. Rules are data: conditions decide WHEN a rule applies, the strategy decides WHO gets the lead.

export const STRATEGIES = ['specific_user', 'round_robin', 'weighted', 'least_loaded', 'sticky_previous_owner', 'team_queue'] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const STRATEGY_LABEL: Record<Strategy, string> = {
  specific_user: 'a specific person',
  round_robin: 'round robin',
  weighted: 'weighted round robin',
  least_loaded: 'whoever has the fewest open leads',
  sticky_previous_owner: 'the previous owner',
  team_queue: 'the team (least loaded member)',
};

export type EscalationAction = 'notify_owner' | 'notify_manager' | 'reassign' | 'send_whatsapp';
export interface EscalationStep {
  step: number;
  /** Minutes after the SLA due time. */
  afterMinutes: number;
  action: EscalationAction;
  targetId?: string;
}

/** Narrow candidates beyond the rule's own list (territory = micro-markets the agent covers). */
export interface CandidateFilter {
  territory?: boolean;
  language?: boolean;
  skill?: string;
}

export interface RuleConditions {
  sourceIds?: string[];
  campaignIds?: string[];
  intents?: string[];
  microMarketIds?: string[];
  projectIds?: string[];
  budgetMinPaise?: number;
  budgetMaxPaise?: number;
  languages?: string[];
  isNri?: boolean;
  hours?: { days: number[]; from: string; to: string };
  candidateFilter?: CandidateFilter;
}

export interface Rule {
  id: string;
  name: string;
  priority: number;
  isActive: boolean;
  conditions: RuleConditions;
  strategy: Strategy;
  targetUserId: string | null;
  targetTeamId: string | null;
  targetUserIds: string[];
  weights: Record<string, number> | null;
  respectAvailability: boolean;
  stickiness: boolean;
  capPerUser: number | null;
  fallbackUserId: string | null;
  slaMinutes: number | null;
  escalation: EscalationStep[];
}

export type Availability = 'available' | 'away' | 'on_leave';

export interface Candidate {
  id: string;
  name: string;
  roleKey: string;
  isActive: boolean;
  availability: Availability;
  languages: string[];
  territoryIds: string[];
  skills: string[];
  teamIds: string[];
  managerId: string | null;
  /** Open leads owned now. */
  openLeads: number;
  /** Last assignment time in ms, for round robin fairness. */
  lastAssignedAt: number | null;
}

/** What the evaluator knows about the incoming lead. */
export interface LeadFacts {
  sourceId: string | null;
  sourceKey: string | null;
  sourceName: string | null;
  campaignId: string | null;
  intent: string | null;
  microMarketIds: string[];
  projectIds: string[];
  /** Budget (buy) or monthly rent (rent) in paise, the larger known bound. */
  budgetPaise: number | null;
  language: string | null;
  isNri: boolean;
  at: Date;
}

export interface RuleState {
  cursor: number;
  lastAssignedUserId: string | null;
}

export interface Decision {
  userId: string | null;
  ruleId: string | null;
  ruleName: string | null;
  reason: 'rule' | 'sticky' | 'fallback';
  strategy: Strategy | null;
  /** Human readable steps, shown in the simulator and on the timeline. */
  explanation: string[];
  /** New round robin state for the matched rule, to persist. */
  nextState: RuleState | null;
  slaMinutes: number | null;
  escalation: EscalationStep[];
}
