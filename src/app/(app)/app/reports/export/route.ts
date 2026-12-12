// GET /app/reports/export?key=...|id=...&format=csv|xlsx&preset=&from=&to=&agent=&source=&project=
// Permission checked (reports export plus view of the underlying module), run with the caller's scope, audited.
import { type NextRequest } from 'next/server';
import { withOrg } from '@/db/client';
import { getSession, requestMeta } from '@/lib/auth';
import { writeAudit } from '@/lib/audit';
import { REPORT_BY_KEY } from '@/modules/reports/catalog';
import { ENTITY_BY_KEY } from '@/modules/reports/custom';
import { exportFilename, reportCsv, reportXlsx } from '@/modules/reports/export';
import { canExportReport, getSavedReportTx, runPrebuiltTx, runSavedTx, type RunParams } from '@/modules/reports/run';

const deny = (status: number, msg: string) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return deny(401, 'Sign in to export reports');
  const sp = req.nextUrl.searchParams;
  const format = sp.get('format') === 'xlsx' ? 'xlsx' : 'csv';
  const p: RunParams = { preset: sp.get('preset'), from: sp.get('from'), to: sp.get('to'), agent: sp.get('agent'), source: sp.get('source'), project: sp.get('project') };
  const key = sp.get('key');
  const id = sp.get('id');
  const now = new Date();
  const meta = await requestMeta();

  const out = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    let res;
    let entityId: string | null = null;
    if (key) {
      const def = REPORT_BY_KEY.get(key);
      if (!def || !canExportReport(session, def.module, !!def.owner)) return null;
      res = await runPrebuiltTx(tx, session, def, p, now);
    } else if (id) {
      const saved = await getSavedReportTx(tx, session, id);
      if (!saved) return null;
      const def = saved.key ? REPORT_BY_KEY.get(saved.key) : null;
      const mod = def ? def.module : ENTITY_BY_KEY.get(saved.object)?.module;
      if (!mod || !canExportReport(session, mod, def ? !!def.owner : true)) return null;
      res = await runSavedTx(tx, session, saved, p, now);
      entityId = saved.id;
    }
    if (!res) return null;
    await writeAudit(tx, {
      orgId: session.orgId, actorId: session.userId, actorType: 'user', action: 'export', entityType: 'reports', entityId,
      summary: `Exported ${res.name} (${res.rows.length.toLocaleString('en-IN')} rows) as ${format.toUpperCase()}`,
      meta: { key: key ?? null, format, from: res.from, to: res.to, rows: res.rows.length, filters: { agent: p.agent ?? null, source: p.source ?? null, project: p.project ?? null } },
      ip: meta.ip, userAgent: meta.userAgent,
    });
    return res;
  });
  if (!out) return deny(403, 'You cannot export this report');

  const name = exportFilename(out, format);
  const headers = { 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
  if (format === 'xlsx') {
    const buf = await reportXlsx(out);
    return new Response(new Uint8Array(buf), { headers: { ...headers, 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } });
  }
  return new Response(reportCsv(out), { headers: { ...headers, 'content-type': 'text/csv; charset=utf-8' } });
}
