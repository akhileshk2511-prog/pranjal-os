// Public surface of the dashboard framework (server). Lane M14-D (reports, custom builder, scheduled reports, exports):
//   import { TILES, loadTiles, drillTile, periodRange } from '@/modules/dashboards';
//   const data = await loadTiles(session, ['leads_new', 'visits_done'], periodRange('30d'));
// TILES lists every tile with its module, format and rollup metrics; drillTile returns the table behind a tile.
// Client components should import './catalog', './period' and './format' directly (no server code).
export { TILES, TILE_KEYS, DASHBOARDS, DASHBOARD_KEYS, isTileKey, isDashboardKey, defaultDashboardFor, canSwitchDashboards } from './catalog';
export { PERIODS, PERIOD_LABEL, DEFAULT_PERIOD, isPeriod, periodRange, previousLabel, type PeriodKey, type PeriodRange, type DateRange } from './period';
export { formatTileValue, formatChange, formatDuration } from './format';
export { loadTiles, loadDashboard, drillTile, visibleTiles, refreshNow } from './queries';
export { ROLLUP_METRICS, type RollupMetric } from '@/modules/rollups';
export type * from './types';
