'use server';
// Client-facing actions behind the /v/{token} link: pick a new slot or cancel. No login; the unguessable token is
// the credential. Rate limited per token and per IP. Every change is audited as actor "client".
import { after } from 'next/server';
import { eq } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { visits } from '@/db/schema';
import { requestMeta } from '@/lib/auth';
import { writeAudit } from '@/lib/audit';
import { rateLimit } from '@/lib/rate-limit';
import { notify } from '@/modules/tasks/notify';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import { cancelVisitReminders, clientReachable, scheduleVisitReminders, syncVisitCalendar } from './core';
import { agentBusy, publicVisit } from './queries';
import { publicCancelInput, publicRescheduleInput } from './schema';
import { clientCanChange } from './service';
import { clashes, slotLabel } from './slots';
import type { VisitStatus } from './types';

type Result = { ok: true; label: string } | { ok: false; error: string };

async function guard(token: string): Promise<string | null> {
  const meta = await requestMeta();
  const a = await rateLimit(`visit-token:${token}`, 10, 10 * 60_000);
  const b = await rateLimit(`visit-ip:${meta.ip ?? 'unknown'}`, 30, 10 * 60_000);
  return a.ok && b.ok ? null : 'Too many attempts. Please try again in a few minutes or call us.';
}

export async function clientReschedule(raw: { token: string; start: string }): Promise<Result> {
  const parsed = publicRescheduleInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'That link or time is not valid' };
  const limited = await guard(parsed.data.token);
  if (limited) return { ok: false, error: limited };
  const pv = await publicVisit(parsed.data.token);
  if (!pv) return { ok: false, error: 'This visit link is not valid any more' };
  if (!pv.canChange) return { ok: false, error: 'This visit can no longer be changed online. Please call us.' };
  const start = new Date(parsed.data.start);
  // Only slots we offered: keeps clients from picking 3 am.
  if (!pv.slots.some((s) => s.start === start.toISOString())) return { ok: false, error: 'That time is no longer free. Please pick another.' };
  const meta = await requestMeta();
  const now = new Date();
  return withOrg({ orgId: pv.orgId }, async (tx) => {
    const [v] = await tx.select().from(visits).where(eq(visits.id, pv.id)).for('update').limit(1);
    if (!v || !clientCanChange(v.status as VisitStatus, v.scheduledStart, now)) return { ok: false as const, error: 'This visit can no longer be changed online' };
    const end = new Date(start.getTime() + (v.scheduledEnd.getTime() - v.scheduledStart.getTime()));
    const busy = await agentBusy(tx, v.agentUserId, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000), v.id);
    if (clashes(start, end, busy)) return { ok: false as const, error: 'That time was just taken. Please pick another.' };
    await tx.update(visits).set({ scheduledStart: start, scheduledEnd: end, status: 'scheduled', confirmedAt: now, updatedAt: now }).where(eq(visits.id, v.id));
    await scheduleVisitReminders(tx, { id: v.id, orgId: pv.orgId, agentUserId: v.agentUserId, contactId: v.contactId, start, clientReachable: await clientReachable(tx, v.contactId) }, now);
    const label = slotLabel(start, now);
    await writeAudit(tx, { orgId: pv.orgId, actorType: 'portal_user', actorId: null, meta: { contactId: v.contactId, via: 'visit_link' }, action: 'update', entityType: 'visits', entityId: v.id, summary: `Client moved ${v.code} to ${label}`, ip: meta.ip, userAgent: meta.userAgent, changes: { start: { from: v.scheduledStart.toISOString(), to: start.toISOString() } } });
    const item = v.leadId
      ? await recordActivity(tx, { orgId: pv.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId, title: `Client moved visit ${v.code} to ${label}`, meta: { visitId: v.id, by: 'client' }, refTable: 'visits', refId: v.id })
      : null;
    await notify(tx, { orgId: pv.orgId, userId: v.agentUserId, type: 'visit.rescheduled', title: `Client moved ${v.code}`, body: `New time: ${label}`, url: `/app/visits/${v.id}`, entityType: 'visit', entityId: v.id, tone: 'warning', channels: ['in_app', 'push'] });
    after(async () => {
      if (item) await publishActivity(pv.orgId, item).catch(() => {});
      await withOrg({ orgId: pv.orgId }, (t) => syncVisitCalendar(t, v.id)).catch(() => {});
    });
    return { ok: true as const, label };
  });
}

export async function clientCancel(raw: { token: string; reason?: string }): Promise<Result> {
  const parsed = publicCancelInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'That link is not valid' };
  const limited = await guard(parsed.data.token);
  if (limited) return { ok: false, error: limited };
  const pv = await publicVisit(parsed.data.token);
  if (!pv) return { ok: false, error: 'This visit link is not valid any more' };
  if (!pv.canChange) return { ok: false, error: 'This visit can no longer be changed online. Please call us.' };
  const meta = await requestMeta();
  return withOrg({ orgId: pv.orgId }, async (tx) => {
    const [v] = await tx.select().from(visits).where(eq(visits.id, pv.id)).for('update').limit(1);
    if (!v) return { ok: false as const, error: 'Visit not found' };
    await tx.update(visits).set({ status: 'cancelled', cancelReason: parsed.data.reason ? `Client: ${parsed.data.reason}` : 'Cancelled by client', updatedAt: new Date() }).where(eq(visits.id, v.id));
    await cancelVisitReminders(tx, v.id);
    await writeAudit(tx, { orgId: pv.orgId, actorType: 'portal_user', actorId: null, meta: { contactId: v.contactId, via: 'visit_link' }, action: 'update', entityType: 'visits', entityId: v.id, summary: `Client cancelled ${v.code}`, ip: meta.ip, userAgent: meta.userAgent });
    const item = v.leadId
      ? await recordActivity(tx, { orgId: pv.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId, title: `Client cancelled visit ${v.code}`, body: parsed.data.reason ?? null, meta: { visitId: v.id, by: 'client' }, refTable: 'visits', refId: v.id })
      : null;
    await notify(tx, { orgId: pv.orgId, userId: v.agentUserId, type: 'visit.cancelled', title: `Client cancelled ${v.code}`, body: parsed.data.reason ?? null, url: v.leadId ? `/app/leads/${v.leadId}` : '/app/visits', entityType: 'visit', entityId: v.id, tone: 'warning', channels: ['in_app', 'push'] });
    after(async () => {
      if (item) await publishActivity(pv.orgId, item).catch(() => {});
      await withOrg({ orgId: pv.orgId }, (t) => syncVisitCalendar(t, v.id)).catch(() => {});
    });
    return { ok: true as const, label: '' };
  });
}
