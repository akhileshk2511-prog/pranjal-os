// Client-safe registry of import specs.
import type { ImportSpec } from './types';
import { listingsSpec } from './targets/listings-spec';
import { ownersSpec } from './targets/owners-spec';
import { leadsSpec } from './targets/leads-spec';

export const IMPORT_SPECS = { listings: listingsSpec, owners: ownersSpec, leads: leadsSpec } as const;
export type ImportEntity = keyof typeof IMPORT_SPECS;
export const isImportEntity = (e: string): e is ImportEntity => e in IMPORT_SPECS;
export function specFor(e: ImportEntity): ImportSpec<unknown> {
  return IMPORT_SPECS[e] as unknown as ImportSpec<unknown>;
}
