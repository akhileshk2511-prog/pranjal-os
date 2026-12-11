// Carpet, built-up and super built-up conversions.
// RERA defines carpet area as net usable floor area. Built-up and super built-up loadings vary by building;
// typical Mumbai defaults below are editable on the page and are assumptions, not facts about any building.
export const DEFAULT_BUILT_UP_LOADING_PCT = 20; // built-up = carpet + 20%
export const DEFAULT_SUPER_LOADING_PCT = 35; // super built-up = carpet + 35%
export const SQFT_PER_SQM = 10.7639;

export type AreaKind = 'carpet' | 'built_up' | 'super_built_up';

export interface AreaResult {
  carpet: number;
  builtUp: number;
  superBuiltUp: number;
  carpetSqm: number;
}

export function convertArea(
  value: number,
  from: AreaKind,
  builtUpLoadingPct = DEFAULT_BUILT_UP_LOADING_PCT,
  superLoadingPct = DEFAULT_SUPER_LOADING_PCT,
): AreaResult {
  const bu = 1 + builtUpLoadingPct / 100;
  const sb = 1 + superLoadingPct / 100;
  const carpet = from === 'carpet' ? value : from === 'built_up' ? value / bu : value / sb;
  const r = (n: number) => Math.round(n);
  return { carpet: r(carpet), builtUp: r(carpet * bu), superBuiltUp: r(carpet * sb), carpetSqm: Math.round((carpet / SQFT_PER_SQM) * 10) / 10 };
}
