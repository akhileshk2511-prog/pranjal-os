// Client-safe types for the leads list (shared by queries, actions and components).

export interface LeadRow {
  id: string;
  code: string;
  contactId: string;
  name: string;
  /** E.164, masked or null per the session's field rules. */
  phone: string | null;
  phoneMasked: boolean;
  email: string | null;
  sourceId: string | null;
  sourceKey: string | null;
  sourceName: string | null;
  subSource: string | null;
  pipelineId: string;
  stageId: string;
  stageName: string;
  stageCategory: string;
  status: string;
  temperature: string;
  score: number;
  ownerUserId: string | null;
  ownerName: string | null;
  ownerActive: boolean;
  teamId: string | null;
  intent: string;
  segment: string;
  purpose: string | null;
  microMarketIds: string[];
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  createdAt: string;
  lastActivityAt: string | null;
  nextTaskAt: string | null;
  nextTaskTitle: string | null;
  reEngagedCount: number;
  timeToFirstContactSeconds: number | null;
}

export interface LeadsPage {
  rows: LeadRow[];
  next: { createdAt: string; id: string } | null;
  ms: number;
}

export interface LeadListOptions {
  sources: { id: string; key: string; name: string }[];
  stages: { id: string; name: string; pipelineId: string; pipelineName: string; category: string; position: number }[];
  owners: { id: string; name: string; isActive: boolean }[];
  teams: { id: string; name: string; memberIds: string[] }[];
  microMarkets: { id: string; name: string }[];
  campaigns: { id: string; name: string }[];
}

/** True when this row's owner is missing or cannot work it (inactive or removed user). */
export function isOrphan(r: Pick<LeadRow, 'ownerUserId' | 'ownerActive'>): boolean {
  return !r.ownerUserId || !r.ownerActive;
}

