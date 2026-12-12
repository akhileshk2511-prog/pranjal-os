import type { ChecklistItem, DealStatus, DealType, OfferBy, OfferStatus } from './service';

export interface DealRow {
  id: string;
  code: string;
  title: string;
  dealType: DealType;
  status: DealStatus;
  stageName: string;
  stageColor: string | null;
  clientName: string;
  agentName: string | null;
  valuePaise: number | null;
  expectedCloseDate: string | null;
  lastOfferPaise: number | null;
  openOffer: boolean;
  checklistDone: number;
  checklistTotal: number;
  updatedAt: string;
}

export interface OfferDTO {
  id: string;
  parentOfferId: string | null;
  madeBy: OfferBy;
  amountPaise: number;
  terms: string | null;
  status: OfferStatus;
  createdAt: string;
  createdByName: string | null;
}

export interface DealDetail {
  id: string;
  code: string;
  title: string;
  dealType: DealType;
  status: DealStatus;
  pipelineId: string;
  stageId: string;
  stages: { id: string; name: string; category: 'open' | 'won' | 'lost' }[];
  lostReasons: { id: string; name: string }[];
  lostReasonName: string | null;
  lead: { id: string; code: string } | null;
  client: { id: string; name: string };
  agent: { id: string; name: string } | null;
  listing: { id: string; code: string; title: string } | null;
  unit: { id: string; projectId: string; label: string } | null;
  valuePaise: number | null;
  tokenPaise: number | null;
  expectedCloseDate: string | null;
  agreementDate: string | null;
  closedAt: string | null;
  notes: string | null;
  checklist: ChecklistItem[];
  offers: OfferDTO[];
  canEdit: boolean;
  createdAt: string;
}
