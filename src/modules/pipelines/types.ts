// Shared client/server shapes for the pipeline board, settings and calendar.
import type { RequiredFieldKey } from './fields';

export interface StageDTO {
  id: string;
  key: string;
  name: string;
  category: 'open' | 'won' | 'lost';
  position: number;
  probability: number;
  color: string | null;
  requiredFields: RequiredFieldKey[];
  slaMinutes: number | null;
  isActive: boolean;
}

export interface PipelineDTO {
  id: string;
  name: string;
  dealType: 'rental' | 'resale' | 'new_project' | 'commercial_lease' | 'commercial_sale';
  isDefault: boolean;
  position: number;
  revivalRules: { reopenOnEnquiry?: boolean; dormantAfterDays?: number };
  stages: StageDTO[];
}

export interface LostReasonDTO {
  id: string;
  name: string;
  dealTypes: string[];
  position: number;
  isActive: boolean;
}

export interface BoardCard {
  id: string;
  code: string;
  stageId: string;
  version: number;
  name: string;
  status: string;
  temperature: 'hot' | 'warm' | 'cold';
  score: number;
  intent: string;
  segment: string;
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  valuePaise: number;
  microMarketIds: string[];
  localities: string[];
  sourceKey: string;
  sourceName: string;
  ownerUserId: string | null;
  ownerName: string | null;
  ownerAvatarUrl: string | null;
  stageEnteredAt: string;
  nextTaskTitle: string | null;
  nextTaskDueAt: string | null;
  nextFollowUpAt: string | null;
  moveInBy: string | null;
  possession: string | null;
  financing: string | null;
  customFields: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BoardData {
  pipeline: PipelineDTO;
  cards: BoardCard[];
  lostReasons: LostReasonDTO[];
  owners: { id: string; name: string }[];
  sources: { key: string; name: string }[];
  microMarkets: { id: string; name: string }[];
  /** Stages with more than this many cards get "show more" for won/lost. */
  closedLimit: number;
}

export interface CalendarItem {
  id: string;
  kind: 'task' | 'visit' | 'follow_up';
  title: string;
  start: string;
  end: string | null;
  leadId: string | null;
  leadCode: string | null;
  assigneeName: string | null;
  status: string;
  editable: boolean;
}
