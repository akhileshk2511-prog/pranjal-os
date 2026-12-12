import type { Category, CostBorneBy, MaintenanceStatus, Priority } from './service';

export interface MaintenanceRow {
  id: string;
  ref: string;
  title: string;
  category: Category;
  priority: Priority;
  status: MaintenanceStatus;
  propertyId: string;
  property: string;
  leaseId: string | null;
  leaseCode: string | null;
  raisedBy: string | null;
  assignedUserId: string | null;
  assignee: string | null;
  vendorContactId: string | null;
  vendor: string | null;
  estimatePaise: number | null;
  actualCostPaise: number | null;
  costBorneBy: CostBorneBy | null;
  ownerApprovedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  visibleToTenant: boolean;
  visibleToLandlord: boolean;
  photoCount: number;
  breached: boolean;
}

export interface MaintenanceDetail extends MaintenanceRow {
  description: string | null;
  photos: { id: string; url: string }[];
  history: { at: string; by: string | null; summary: string }[];
}

export type MaintenanceFilter = 'open' | 'mine' | 'approval' | 'done' | 'all';
