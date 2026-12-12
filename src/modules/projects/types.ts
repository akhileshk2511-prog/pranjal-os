import type { UnitStatus } from '@/modules/inventory/service';

export interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  developerName: string | null;
  microMarketName: string;
  reraNumbers: string[];
  possessionDate: string | null;
  priceFromPaise: number | null;
  priceToPaise: number | null;
  towers: number;
  counts: Record<UnitStatus, number>;
  totalUnits: number;
}

/** One grid cell. Kept small: a 500 unit project ships about 60 KB before compression. */
export interface GridUnitDTO {
  id: string;
  towerId: string;
  floorNumber: number;
  unitNumber: string;
  bhk: number | null;
  unitType: string | null;
  carpetSqft: number | null;
  facing: string | null;
  status: UnitStatus;
  holdExpiresAt: string | null;
  holdByUserId: string | null;
  holdByName: string | null;
  version: number;
}

export interface TowerDTO {
  id: string;
  name: string;
  floorsCount: number;
  unitsPerFloor: number | null;
  reraNumber: string | null;
  possessionDate: string | null;
  constructionStage: string | null;
}

export interface InventoryDTO {
  project: { id: string; name: string; slug: string; status: string; reraNumbers: string[]; microMarketName: string; developerName: string | null; possessionDate: string | null };
  towers: TowerDTO[];
  units: GridUnitDTO[];
  /** Server time the snapshot was taken (ISO), so countdowns do not depend on a skewed client clock. */
  at: string;
}
