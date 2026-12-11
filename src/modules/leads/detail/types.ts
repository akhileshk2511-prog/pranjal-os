// Lead record DTO shared by the full page and the side panel.
import type { LostReasonDTO, PipelineDTO } from '@/modules/pipelines/types';
import type { TimelineItem } from '@/modules/timeline/types';

export interface UtmTouch {
  touch: 'first' | 'last' | 'other';
  source: string | null;
  medium: string | null;
  campaign: string | null;
  landingPage: string | null;
  referrer: string | null;
  at: string;
}

export interface Requirement {
  intent: 'buy' | 'rent' | 'lease' | 'invest' | 'sell' | 'let_out';
  segment: 'residential' | 'commercial';
  propertyTypes: string[];
  bhkMin: number | null;
  bhkMax: number | null;
  carpetMinSqft: number | null;
  carpetMaxSqft: number | null;
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  depositMaxPaise: number | null;
  microMarketIds: string[];
  localityNotes: string | null;
  possession: string | null;
  moveInBy: string | null;
  furnishing: string[];
  parkingRequired: number | null;
  purpose: string | null;
  financing: string | null;
  loanPreapproved: boolean | null;
  tenantProfile: string | null;
  petsRequired: boolean | null;
  isNri: boolean;
  language: string | null;
}

export interface LeadRecord {
  id: string;
  code: string;
  status: string;
  temperature: 'hot' | 'warm' | 'cold';
  score: number;
  scoreFactors: { factor: string; points: number; reason: string }[];
  scoreAt: string | null;
  summary: string | null;
  nextBestAction: string | null;
  createdAt: string;
  lastActivityAt: string | null;
  nextFollowUpAt: string | null;
  slaDueAt: string | null;
  slaBreached: boolean;
  reEngagedCount: number;
  visitsCount: number;
  timeToAssignSeconds: number | null;
  timeToFirstContactSeconds: number | null;
  version: number;
  contact: {
    id: string;
    fullName: string;
    phone: string | null; // masked unless the role can read it
    phoneMasked: boolean;
    whatsappPhone: string | null;
    email: string | null;
    roles: string[];
    dnd: boolean;
    doNotContact: boolean;
    language: string | null;
  };
  viewer: { id: string; name: string };
  canRevealPhone: boolean;
  canEdit: boolean;
  owner: { id: string; name: string } | null;
  presales: { id: string; name: string } | null;
  pipeline: { id: string; name: string; dealType: string };
  stage: { id: string; name: string; category: string; color: string | null };
  stages: { id: string; name: string; category: string; color: string | null; position: number }[];
  pipelineFull: PipelineDTO;
  lostReasons: LostReasonDTO[];
  customFields: Record<string, unknown>;
  source: { name: string; category: string } | null;
  subSource: string | null;
  campaign: { id: string; name: string } | null;
  utm: UtmTouch[];
  tags: { id: string; name: string; color: string | null }[];
  consents: { purpose: string; status: 'granted' | 'withdrawn'; at: string; source: string }[];
  collaborators: { id: string; name: string }[];
  requirement: Requirement;
  microMarkets: { id: string; name: string }[];
  mentionUsers: { id: string; fullName: string }[];
  recentTimeline?: TimelineItem[];
}
