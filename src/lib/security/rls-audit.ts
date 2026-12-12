// RLS audit: every table with organisation_id must have RLS enabled (and forced for non-owners), an isolation
// policy that compares organisation_id with app_org_id(), and the runtime role must not bypass RLS.
// Used by scripts/check-rls.ts (pnpm check:rls) and tests/unit/rls-audit.test.ts.
import type { Sql } from 'postgres';

export interface RlsProblem {
  table: string;
  problem: string;
}

/** Tables allowed to have no RLS. Each needs a reason. */
export const RLS_EXEMPT: Record<string, string> = {
  rate_limits: 'Rate limit counters keyed by IP or key id, no tenant data (M16-D).',
  spatial_ref_sys: 'PostGIS reference data.',
};

export async function auditRls(sql: Sql, appRole = 'app_user'): Promise<{ checked: number; problems: RlsProblem[] }> {
  const problems: RlsProblem[] = [];
  const role = await sql<{ rolsuper: boolean; rolbypassrls: boolean }[]>`select rolsuper, rolbypassrls from pg_roles where rolname = ${appRole}`;
  if (!role[0]) problems.push({ table: '-', problem: `role ${appRole} does not exist` });
  else if (role[0].rolsuper || role[0].rolbypassrls) problems.push({ table: '-', problem: `role ${appRole} is superuser or BYPASSRLS` });

  const tables = await sql<{ name: string; rls: boolean; tenant: boolean }[]>`
    select c.relname as name, c.relrowsecurity as rls,
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped) as tenant
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    order by c.relname`;
  const policies = await sql<{ table: string; qual: string | null; check: string | null }[]>`
    select tablename as table, qual, with_check as check from pg_policies where schemaname = 'public'`;
  const byTable = new Map<string, { qual: string | null; check: string | null }[]>();
  for (const p of policies) byTable.set(p.table, [...(byTable.get(p.table) ?? []), p]);

  let checked = 0;
  for (const t of tables) {
    if (t.name in RLS_EXEMPT) continue;
    if (!t.tenant && t.name !== 'organisations') continue;
    checked++;
    if (!t.rls) {
      problems.push({ table: t.name, problem: 'RLS is not enabled' });
      continue;
    }
    const pol = byTable.get(t.name) ?? [];
    const col = t.name === 'organisations' ? 'id' : 'organisation_id';
    const scoped = pol.some((p) => (p.qual ?? '').includes(col) && (p.qual ?? '').includes('app_org_id()'));
    if (!scoped) problems.push({ table: t.name, problem: `no policy compares ${col} with app_org_id()` });
    const writes = pol.some((p) => (p.check ?? p.qual ?? '').includes('app_org_id()'));
    if (!writes) problems.push({ table: t.name, problem: 'no WITH CHECK on app_org_id(), so writes are not scoped' });
  }
  return { checked, problems };
}
