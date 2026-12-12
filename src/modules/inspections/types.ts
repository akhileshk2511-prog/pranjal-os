import type { ChecklistItem, Comparison, InspectionKind, InspectionStatus, MeterReading } from './service';

export interface InspectionRow {
  id: string;
  kind: InspectionKind;
  status: InspectionStatus;
  propertyId: string;
  property: string;
  leaseId: string | null;
  leaseCode: string | null;
  inspector: string | null;
  scheduledAt: string | null;
  completedAt: string | null;
  flagged: number;
  items: number;
  damagesPaise: number | null;
}

export interface InspectionDetail extends InspectionRow {
  checklist: ChecklistItem[];
  meterReadings: MeterReading[];
  signedByTenantAt: string | null;
  signedByLandlordAt: string | null;
  /** Signed URLs for every photo on the checklist and meters, valid for an hour. */
  photos: Record<string, string>;
  baseline: { id: string; completedAt: string | null; checklist: ChecklistItem[]; meterReadings: MeterReading[] } | null;
  comparison: Comparison | null;
  depositHeldPaise: number | null;
}
