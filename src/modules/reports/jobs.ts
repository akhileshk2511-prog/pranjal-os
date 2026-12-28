// Scheduled reports: the minute tick claims due schedules and queues report.scheduled; the handler runs the report
// as each recipient (so nobody receives rows they could not open in the app) and sends it by email and WhatsApp mocks.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { defaultFrom, emailAdapter } from '@/integrations/email';
import { whatsappSender } from '@/modules/whatsapp/connection';
import { loadPermissions } from '@/integrations/auth/local';
import { writeAudit } from '@/lib/audit';
import { enqueue } from '@/lib/jobs';
import { cadenceLabel, cronToCadence, nextRunAt, rangeLabel, scheduleWindow, type Cadence } from './range';
import { runSavedTx, type SavedReport, type ScopeSession } from './run';
import { formatCell, type ReportResult } from './types';

const DAILY: Cadence = { frequency: 'daily', hour: 8, minute: 0 };
const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

interface Recipient {
  id: string;
  orgId: string;
  fullName: string;
  email: string;
  phone: string | null;
  roleId: string;
  branchId: string | null;
  isSuperAdmin: boolean;
}

async function recipientSession(r: Recipient): Promise<ScopeSession> {
  const teams = (await ownerDb().execute(sql`select team_id as id from team_members where user_id = ${r.id} and deleted_at is null`)) as unknown as { id: string }[];
  return { userId: r.id, orgId: r.orgId, permissions: await loadPermissions(r.roleId), isSuperAdmin: r.isSuperAdmin, teamIds: teams.map((t) => t.id), branchId: r.branchId };
}

export function reportLink(r: Pick<SavedReport, 'id' | 'key'>, from: string, to: string): string {
  const q = `preset=custom&from=${from}&to=${to}`;
  return r.key ? `${siteUrl()}/app/reports/${r.key}?${q}` : `${siteUrl()}/app/reports/saved/${r.id}?${q}`;
}

/** HTML email body: the first 50 rows and the totals. */
export function renderReportEmail(res: ReportResult, orgName: string, link: string): { subject: string; html: string; text: string } {
  const period = rangeLabel(res.from, res.to);
  const head = res.columns.map((c) => `<th style="text-align:${c.kind === 'text' || c.kind === 'date' ? 'left' : 'right'};padding:6px 8px;border-bottom:1px solid #ddd">${esc(c.label)}</th>`).join('');
  const row = (r: Record<string, unknown>, bold = false) =>
    `<tr>${res.columns.map((c) => `<td style="text-align:${c.kind === 'text' || c.kind === 'date' ? 'left' : 'right'};padding:6px 8px;border-bottom:1px solid #eee${bold ? ';font-weight:600' : ''}">${esc(formatCell(c.kind, r[c.key]))}</td>`).join('')}</tr>`;
  const body = res.rows.slice(0, 50).map((r) => row(r)).join('') + (res.totals ? row(res.totals, true) : '');
  const more = res.rows.length > 50 ? `<p style="color:#666">Showing 50 of ${res.rows.length.toLocaleString('en-IN')} rows.</p>` : '';
  const empty = res.rows.length ? '' : '<p>No data in this period.</p>';
  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;color:#1a1a1a">
<h2 style="margin:0 0 4px">${esc(res.name)}</h2><p style="margin:0 0 12px;color:#666">${esc(period)}. ${esc(res.description)}</p>
${empty}${res.rows.length ? `<table style="border-collapse:collapse">${`<thead><tr>${head}</tr></thead>`}<tbody>${body}</tbody></table>` : ''}${more}
<p><a href="${esc(link)}">Open the report in ${esc(orgName)} OS</a></p></div>`;
  const textRows = res.rows.slice(0, 20).map((r) => res.columns.map((c) => formatCell(c.kind, r[c.key])).join(' | '));
  const text = [`${res.name}, ${period}`, '', res.columns.map((c) => c.label).join(' | '), ...textRows, '', link].join('\n');
  return { subject: `${res.name}: ${period}`, html, text };
}

/** Short WhatsApp text: top 5 rows, first and second column. */
export function renderReportWhatsApp(res: ReportResult, link: string): string {
  const [a, b] = res.columns;
  const lines = res.rows.slice(0, 5).map((r) => `${a ? formatCell(a.kind, r[a.key]) : ''}${b ? `: ${formatCell(b.kind, r[b.key])}` : ''}`);
  return [`*${res.name}*`, rangeLabel(res.from, res.to), '', ...(lines.length ? lines : ['No data in this period.']), '', `Full report: ${link}`].join('\n');
}

export interface ScheduleRunResult {
  sent: { userId: string; channel: 'email' | 'whatsapp' }[];
  skipped: { userId: string; reason: string }[];
}

export async function runSchedule(orgId: string, scheduleId: string, now = new Date()): Promise<ScheduleRunResult | null> {
  const db = ownerDb();
  const [row] = (await db.execute(sql`
    select s.id, s.cron, s.channels, s.recipient_user_ids as "recipientUserIds", s.created_by as "createdBy",
      r.id as "reportId", r.key, r.name, r.description, r.object, r.definition, r.visibility, r.owner_user_id as "ownerUserId", r.is_system as "isSystem", o.name as "orgName"
    from report_schedules s join reports r on r.id = s.report_id join organisations o on o.id = s.organisation_id
    where s.id = ${scheduleId} and s.organisation_id = ${orgId} and s.deleted_at is null and r.deleted_at is null`)) as unknown as {
    id: string; cron: string; channels: string[]; recipientUserIds: string[]; createdBy: string | null; reportId: string; key: string | null; name: string; description: string | null;
    object: string; definition: unknown; visibility: 'private' | 'team' | 'org'; ownerUserId: string | null; isSystem: boolean; orgName: string;
  }[];
  if (!row) return null;
  const cadence = cronToCadence(row.cron) ?? DAILY;
  const { from, to } = scheduleWindow(cadence, now);
  const report: SavedReport = { id: row.reportId, name: row.name, description: row.description, object: row.object, definition: row.definition, visibility: row.visibility, ownerUserId: row.ownerUserId, isSystem: row.isSystem, key: row.key };
  const people = (await db.execute(sql`
    select id, organisation_id as "orgId", full_name as "fullName", email, phone, role_id as "roleId", branch_id as "branchId", is_super_admin as "isSuperAdmin"
    from users where id = any(${`{${row.recipientUserIds.join(',')}}`}::uuid[]) and organisation_id = ${orgId} and deleted_at is null and is_active`)) as unknown as Recipient[];
  const out: ScheduleRunResult = { sent: [], skipped: [] };
  const link = reportLink(report, from, to);
  for (const p of people) {
    const s = await recipientSession(p);
    const res = await withOrg({ orgId, userId: p.id }, (tx) => runSavedTx(tx, s, report, { preset: 'custom', from, to }, now)).catch(() => null);
    if (!res) {
      out.skipped.push({ userId: p.id, reason: 'no access' });
      continue;
    }
    if (row.channels.includes('email')) {
      const m = renderReportEmail(res, row.orgName, link);
      const r = await emailAdapter().send({ to: { email: p.email, name: p.fullName }, from: defaultFrom(row.orgName), subject: m.subject, html: m.html, text: m.text, ref: `report:${row.id}`, tags: { kind: 'scheduled_report' } });
      if (r.status !== 'failed') out.sent.push({ userId: p.id, channel: 'email' });
      else out.skipped.push({ userId: p.id, reason: `email failed: ${r.error ?? ''}` });
    }
    if (row.channels.includes('whatsapp')) {
      if (!p.phone) out.skipped.push({ userId: p.id, reason: 'no phone' });
      else {
        const to = p.phone;
        try {
          const wa = await withOrg({ orgId }, whatsappSender);
          await wa.sendText({ orgId, messageId: randomUUID(), to, body: renderReportWhatsApp(res, link) });
          out.sent.push({ userId: p.id, channel: 'whatsapp' });
        } catch (e) {
          out.skipped.push({ userId: p.id, reason: `WhatsApp failed: ${e instanceof Error ? e.message : 'unknown error'}` });
        }
      }
    }
  }
  for (const id of row.recipientUserIds) if (!people.some((p) => p.id === id)) out.skipped.push({ userId: id, reason: 'inactive' });
  await withOrg({ orgId }, async (tx) => {
    await tx.execute(sql`update report_schedules set last_run_at = ${now.toISOString()}::timestamptz, next_run_at = ${nextRunAt(cadence, now).toISOString()}::timestamptz, updated_at = now() where id = ${row.id}`);
    await writeAudit(tx, {
      orgId, actorType: 'system', action: 'send', entityType: 'report_schedules', entityId: row.id,
      summary: `Sent ${row.name} (${rangeLabel(from, to)}) ${out.sent.length} time${out.sent.length === 1 ? '' : 's'}`,
      meta: { reportId: row.reportId, from, to, sent: out.sent, skipped: out.skipped, cadence: cadenceLabel(cadence) },
    });
  });
  return out;
}

/** Minute tick: claim due schedules (moving next_run_at first, so two workers never send twice) and queue them. */
export async function reportScheduleTick(now = new Date()): Promise<{ queued: number }> {
  const due = (await ownerDb().execute(sql`
    select id, organisation_id as "orgId", cron, next_run_at as "nextRunAt" from report_schedules
    where deleted_at is null and is_active and next_run_at is not null and next_run_at <= ${now.toISOString()}::timestamptz
    order by next_run_at limit 50`)) as unknown as { id: string; orgId: string; cron: string; nextRunAt: string }[];
  let queued = 0;
  for (const d of due) {
    const next = nextRunAt(cronToCadence(d.cron) ?? DAILY, now);
    const claimed = (await ownerDb().execute(sql`
      update report_schedules set next_run_at = ${next.toISOString()}::timestamptz where id = ${d.id} and next_run_at = ${d.nextRunAt}::timestamptz returning id`)) as unknown as unknown[];
    if (!claimed.length) continue;
    await enqueue('report.scheduled', { orgId: d.orgId, scheduleId: d.id }, { retryLimit: 1 });
    queued++;
  }
  return { queued };
}
