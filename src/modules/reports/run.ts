// Runs prebuilt and custom reports on the server, inside withOrg (RLS) with the caller's data scope.
import 'server-only';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { reports } from '@/db/schema';
import type { AppModule, DataScope, Session } from '@/lib/auth/types';
import { can, scopeFor } from '@/lib/rbac';
import { REPORT_BY_KEY, REPORTS, summaryOf, type QueryCtx, type ReportDef } from './catalog';
import { ENTITY_BY_KEY, customDefinitionSchema, type CustomDefinition } from './custom';
import { resolveRange } from './range';
import { computeTotals, type ReportColumn, type ReportResult, type ReportRow, type ReportSummary } from './types';

export type ScopeSession = Pick<Session, 'userId' | 'orgId' | 'permissions' | 'isSuperAdmin' | 'teamIds' | 'branchId'>;

const RANK: Record<DataScope, number> = { own: 0, team: 1, branch: 2, all: 3 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROWS = 5000;

/**
 * Data scope for a report on `module`: the narrower of report access and module access. Reports without an owner
 * column (inventory, money, marketing) need org-wide view of their module.
 */
export function reportScope(s: ScopeSession, module: AppModule, hasOwner: boolean): DataScope | null {
  const r = scopeFor(s, 'reports', 'view');
  const m = scopeFor(s, module, 'view');
  if (!r || !m) return null;
  if (!hasOwner) return m === 'all' ? 'all' : null;
  return RANK[r] <= RANK[m] ? r : m;
}

export function canExportReport(s: ScopeSession, module: AppModule, hasOwner: boolean): boolean {
  return can(s, 'reports', 'export') && reportScope(s, module, hasOwner) !== null;
}

export function availableReports(s: ScopeSession): ReportSummary[] {
  return REPORTS.filter((r) => reportScope(s, r.module, !!r.owner) !== null).map(summaryOf);
}

export interface RunParams {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  agent?: string | null;
  source?: string | null;
  project?: string | null;
}

/** Owner-column restriction for a scope, plus the optional agent filter. Exported for tests. */
export function scopeSql(s: ScopeSession, scope: DataScope, ownerExpr: string, agentId?: string | null): SQL {
  const col = sql.raw(ownerExpr);
  let base: SQL;
  switch (scope) {
    case 'all':
      base = sql`true`;
      break;
    case 'branch':
      base = s.branchId ? sql`${col} in (select bu.id from users bu where bu.branch_id = ${s.branchId} and bu.deleted_at is null)` : sql`${col} = ${s.userId}`;
      break;
    case 'team': {
      if (!s.teamIds.length) {
        base = sql`${col} = ${s.userId}`;
        break;
      }
      const ids = sql.join(s.teamIds.map((id) => sql`${id}::uuid`), sql`, `);
      base = sql`(${col} = ${s.userId} or ${col} in (select tm.user_id from team_members tm where tm.team_id in (${ids}) and tm.deleted_at is null))`;
      break;
    }
    default:
      base = sql`${col} = ${s.userId}`;
  }
  return agentId && UUID.test(agentId) ? sql`(${base} and ${col} = ${agentId}::uuid)` : base;
}

function ctxFor(s: ScopeSession, scope: DataScope, from: string, to: string, p: RunParams): QueryCtx {
  const start = sql`(${from}::date::timestamp at time zone 'Asia/Kolkata')`;
  const end = sql`((${to}::date + 1)::timestamp at time zone 'Asia/Kolkata')`;
  return {
    from,
    to,
    range: (col) => sql`(${sql.raw(col)} >= ${start} and ${sql.raw(col)} < ${end})`,
    days: (col) => sql`(${sql.raw(col)} between ${from}::date and ${to}::date)`,
    until: (col) => sql`${sql.raw(col)} < ${end}`,
    scope: (expr) => scopeSql(s, scope, expr, p.agent),
    source: (col) => (p.source && UUID.test(p.source) ? sql`${sql.raw(col)} = ${p.source}::uuid` : sql`true`),
    project: (col) => (p.project && UUID.test(p.project) ? sql`${sql.raw(col)} = ${p.project}::uuid` : sql`true`),
  };
}

async function exec(tx: Tx, q: SQL): Promise<ReportRow[]> {
  await tx.execute(sql`set local statement_timeout = '15s'`);
  return (await tx.execute(q)) as unknown as ReportRow[];
}

function shape(rows: ReportRow[], columns: ReportColumn[]) {
  const truncated = rows.length > MAX_ROWS;
  const kept = truncated ? rows.slice(0, MAX_ROWS) : rows;
  // Keep only declared columns so helper fields (sort keys) never reach the screen or a file.
  const clean = kept.map((r) => Object.fromEntries(columns.map((c) => [c.key, r[c.key] ?? null])) as ReportRow);
  return { rows: clean, truncated, totals: computeTotals(columns, clean) };
}

/** Runs a prebuilt report in an existing transaction. Null when the caller may not see it. */
export async function runPrebuiltTx(tx: Tx, s: ScopeSession, def: ReportDef, p: RunParams, now: Date): Promise<ReportResult | null> {
  const scope = reportScope(s, def.module, !!def.owner);
  if (!scope) return null;
  const { from, to } = resolveRange(p, now);
  const t0 = performance.now();
  const raw = await exec(tx, def.query(ctxFor(s, scope, from, to, p)));
  const ms = Math.round(performance.now() - t0);
  const { rows, truncated, totals } = shape(raw, def.columns);
  return { key: def.key, name: def.name, description: def.description, columns: def.columns, rows, totals, chart: def.chart ?? null, from, to, ms, truncated };
}

export async function runReport(s: ScopeSession, key: string, p: RunParams, now = new Date()): Promise<ReportResult | null> {
  const def = REPORT_BY_KEY.get(key);
  if (!def) return null;
  return withOrg({ orgId: s.orgId, userId: s.userId }, (tx) => runPrebuiltTx(tx, s, def, p, now));
}

// ---------- custom ----------

export function customModule(def: CustomDefinition): AppModule | null {
  return ENTITY_BY_KEY.get(def.object)?.module ?? null;
}

export function buildCustomSql(s: ScopeSession, scope: DataScope, d: CustomDefinition, from: string, to: string, agent?: string | null): { query: SQL; columns: ReportColumn[] } {
  const e = ENTITY_BY_KEY.get(d.object);
  if (!e) throw new Error('Unknown entity');
  const ctx = ctxFor(s, scope, from, to, { agent });
  const dimByKey = new Map(e.dims.map((x) => [x.key, x]));
  const fieldByKey = new Map([...e.dims, ...e.fields].map((x) => [x.key, x]));
  const where: SQL[] = [sql.raw(e.where), e.dateIsDay ? ctx.days(e.date) : ctx.range(e.date), ctx.scope(e.owner)];
  for (const f of d.filters) {
    const dim = dimByKey.get(f.field);
    if (dim) where.push(sql`(${sql.raw(dim.expr)})::text = ${f.value}`);
  }
  const cond = sql.join(where, sql` and `);
  if (d.mode === 'list') {
    const cols = d.fields.map((k) => fieldByKey.get(k)).filter((x): x is NonNullable<typeof x> => !!x);
    const select = sql.join(cols.map((c) => sql`${sql.raw(c.expr)} as ${sql.identifier(c.key)}`), sql`, `);
    return {
      query: sql`select ${select} from ${sql.raw(e.from)} where ${cond} order by ${sql.raw(e.date)} desc limit ${MAX_ROWS + 1}`,
      columns: cols.map((c) => ({ key: c.key, label: c.label, kind: c.kind ?? 'text' })),
    };
  }
  const dims = d.groupBy.map((k) => dimByKey.get(k)).filter((x): x is NonNullable<typeof x> => !!x);
  const measureByKey = new Map(e.measures.map((m) => [m.key, m]));
  const ms = d.measures.map((k) => measureByKey.get(k)).filter((x): x is NonNullable<typeof x> => !!x);
  const select = sql.join(
    [...dims.map((x) => sql`${sql.raw(x.expr)} as ${sql.identifier(x.key)}`), ...ms.map((m) => sql`${sql.raw(m.expr)} as ${sql.identifier(m.key)}`)],
    sql`, `,
  );
  const groupBy = sql.raw(dims.map((_, i) => String(i + 1)).join(', '));
  // Time dimensions read best in order; everything else by the first measure.
  const timeFirst = dims[0] && (dims[0].key === 'month' || dims[0].key === 'day');
  const order = timeFirst ? sql.raw('1') : sql.raw(`${dims.length + 1} desc nulls last`);
  return {
    query: sql`select ${select} from ${sql.raw(e.from)} where ${cond} group by ${groupBy} order by ${order} limit ${MAX_ROWS + 1}`,
    columns: [...dims.map((x) => ({ key: x.key, label: x.label, kind: x.kind ?? ('text' as const) })), ...ms.map((m) => ({ key: m.key, label: m.label, kind: m.kind }))],
  };
}

export async function runCustomTx(tx: Tx, s: ScopeSession, raw: unknown, name: string, p: RunParams, now: Date, key = 'custom'): Promise<ReportResult | null> {
  const parsed = customDefinitionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const d = parsed.data;
  const e = ENTITY_BY_KEY.get(d.object)!;
  const scope = reportScope(s, e.module, true);
  if (!scope) return null;
  const { from, to } = resolveRange(p, now);
  const { query, columns } = buildCustomSql(s, scope, d, from, to, p.agent);
  const t0 = performance.now();
  const out = await exec(tx, query);
  const ms = Math.round(performance.now() - t0);
  const { rows, truncated, totals } = shape(out, columns);
  const chart = d.mode === 'summary' && d.chart !== 'none' && d.groupBy.length === 1 && rows.length > 1 ? { type: d.chart, x: d.groupBy[0]!, y: d.measures.slice(0, 2) } : null;
  return { key, name, description: `${e.label}, custom report`, columns, rows, totals: d.mode === 'summary' ? totals : null, chart, from, to, ms, truncated };
}

// ---------- saved reports ----------

export interface SavedReport {
  id: string;
  name: string;
  description: string | null;
  object: string;
  definition: unknown;
  visibility: 'private' | 'team' | 'org';
  ownerUserId: string | null;
  isSystem: boolean;
  key: string | null;
}

/** Saved custom reports the caller can open: their own, plus ones shared with the organisation. */
export async function listSavedReports(s: ScopeSession): Promise<SavedReport[]> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = await tx
      .select({ id: reports.id, name: reports.name, description: reports.description, object: reports.object, definition: reports.definition, visibility: reports.visibility, ownerUserId: reports.ownerUserId, isSystem: reports.isSystem, key: reports.key })
      .from(reports)
      .where(and(isNull(reports.deletedAt), eq(reports.isSystem, false), sql`(${reports.ownerUserId} = ${s.userId} or ${reports.visibility} = 'org')`))
      .orderBy(reports.name);
    return rows.filter((r) => {
      const e = ENTITY_BY_KEY.get(r.object);
      return !!e && reportScope(s, e.module, true) !== null;
    });
  });
}

export async function getSavedReportTx(tx: Tx, s: ScopeSession, id: string): Promise<SavedReport | null> {
  if (!UUID.test(id)) return null;
  const [r] = await tx
    .select({ id: reports.id, name: reports.name, description: reports.description, object: reports.object, definition: reports.definition, visibility: reports.visibility, ownerUserId: reports.ownerUserId, isSystem: reports.isSystem, key: reports.key })
    .from(reports)
    .where(and(eq(reports.id, id), isNull(reports.deletedAt)))
    .limit(1);
  if (!r) return null;
  if (!r.isSystem && r.ownerUserId !== s.userId && r.visibility !== 'org') return null;
  return r;
}

/** Runs a saved report row (prebuilt system row or custom). */
export async function runSavedTx(tx: Tx, s: ScopeSession, r: SavedReport, p: RunParams, now: Date): Promise<ReportResult | null> {
  if (r.key) {
    const def = REPORT_BY_KEY.get(r.key);
    return def ? runPrebuiltTx(tx, s, def, p, now) : null;
  }
  return runCustomTx(tx, s, r.definition, r.name, p, now, r.id);
}

export async function runSaved(s: ScopeSession, id: string, p: RunParams, now = new Date()): Promise<{ report: SavedReport; result: ReportResult | null } | null> {
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const report = await getSavedReportTx(tx, s, id);
    if (!report) return null;
    return { report, result: await runSavedTx(tx, s, report, p, now) };
  });
}

// ---------- filter options ----------

export interface FilterOptions {
  agents: { id: string; name: string }[];
  sources: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}

/** Agents within the caller's report scope, plus sources and projects. */
export async function filterOptions(s: ScopeSession): Promise<FilterOptions> {
  const scope = scopeFor(s, 'reports', 'view') ?? 'own';
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const agents = (await tx.execute(sql`select u.id, u.full_name as name from users u where u.deleted_at is null and u.is_active and ${scopeSql(s, scope, 'u.id')} order by u.full_name`)) as unknown as { id: string; name: string }[];
    const sources = (await tx.execute(sql`select id, name from lead_sources where deleted_at is null and is_active order by name`)) as unknown as { id: string; name: string }[];
    const projects = can(s, 'projects', 'view') || can(s, 'units', 'view')
      ? ((await tx.execute(sql`select id, name from projects where deleted_at is null order by name`)) as unknown as { id: string; name: string }[])
      : [];
    return { agents: [...agents], sources: [...sources], projects: [...projects] };
  });
}

/** Distinct values of one grouping, for the builder's filter picker. */
export async function dimensionValues(s: ScopeSession, object: string, dimKey: string): Promise<string[]> {
  const e = ENTITY_BY_KEY.get(object);
  const dim = e?.dims.find((d) => d.key === dimKey);
  if (!e || !dim) return [];
  const scope = reportScope(s, e.module, true);
  if (!scope) return [];
  return withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
    const rows = (await tx.execute(
      sql`select distinct (${sql.raw(dim.expr)})::text as v from ${sql.raw(e.from)} where ${sql.raw(e.where)} and ${scopeSql(s, scope, e.owner)} order by 1 limit 200`,
    )) as unknown as { v: string | null }[];
    return rows.map((r) => r.v).filter((v): v is string => !!v);
  });
}

export { REPORTS, REPORT_BY_KEY };
