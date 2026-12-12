import type { HolderType, KeyAction, KeyStatus } from './service';

export interface KeyRow {
  id: string;
  tagNumber: string | null;
  label: string;
  copies: number;
  location: string | null;
  propertyId: string;
  property: string;
  status: KeyStatus;
  holderType: HolderType;
  holder: string | null;
  holderUserId: string | null;
  dueBackAt: string | null;
  overdue: boolean;
  lastMovedAt: string | null;
}

export interface KeyMovementRow {
  id: string;
  action: KeyAction;
  to: string | null;
  toHolderType: HolderType | null;
  purpose: string | null;
  dueBackAt: string | null;
  occurredAt: string;
  by: string | null;
}

export type KeyFilter = 'all' | 'out' | 'overdue' | 'in_office' | 'mine';
