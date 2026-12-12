// Visit side effects shared by staff actions, the client reschedule link and the worker.
import 'server-only';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contacts, leads, reminders, stages, users, visitListings, visits } from '@/db/schema';
import { calendar } from '@/integrations/calendar';
import type { Session } from '@/lib/auth/types';
import { ActionError } from '@/lib/action';
import { publish, topics } from '@/lib/realtime/server';
import { runStageHooks } from '@/modules/pipelines/hooks';
import { moveLeadToStage, type MoveResult } from '@/modules/pipelines/move';
import { reminderPlan } from './service';
export { sendClientWhatsApp } from './messaging';
import { slotLabel } from './slots';

const PENDING_KINDS = ['visit', 'visit_missed'];

export async function cancelVisitReminders(tx: Tx, visitId: string): Promise<void> {
  await tx
    .update(reminders)
    .set({ status: 'cancelled' })
    .where(and(inArray(reminders.entityType, PENDING_KINDS), eq(reminders.entityId, visitId), eq(reminders.status, 'pending')));
}

/** Replace pending reminders for a visit with the 24 h / 2 h / missed plan. Returns how many were queued. */
export async function scheduleVisitReminders(
  tx: Tx,
  v: { id: string; orgId: string; agentUserId: string; contactId: string; start: Date; clientReachable: boolean },
  now = new Date(),
): Promise<number> {
  await cancelVisitReminders(tx, v.id);
  const plan = reminderPlan(v.start, now, { clientReachable: v.clientReachable });
  if (!plan.length) return 0;
  await tx.insert(reminders).values(
    plan.map((r) => ({
      organisationId: v.orgId,
      entityType: r.entityType,
      entityId: v.id,
      userId: r.to === 'agent' ? v.agentUserId : null,
      contactId: r.to === 'client' ? v.contactId : null,
      channel: r.channel,
      sendAt: r.sendAt,
    })),
  );
  return plan.length;
}

/** Contacts who opted out get no WhatsApp. Visit messages are transactional (service), so NCPR DND does not block them. */
export async function clientReachable(tx: Tx, contactId: string): Promise<boolean> {
  const [c] = await tx.select({ dnc: contacts.doNotContact, wa: contacts.whatsappPhone, ph: contacts.primaryPhone }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
  return !!c && !c.dnc && !!(c.wa ?? c.ph);
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

export function confirmationText(v: { firstName: string; start: Date; places: string[]; agentName: string; token: string | null }, now = new Date()): string {
  const where = v.places.length ? ` to see ${v.places.slice(0, 3).join(', ')}` : '';
  const link = v.token ? ` Need to change it? ${siteUrl()}/v/${v.token}` : '';
  return `Hi ${v.firstName}, your visit${where} is booked for ${slotLabel(v.start, now)} with ${v.agentName} from Pranjal Properties.${link}`;
}

/**
 * Move the lead forward to a stage key ("visit_scheduled" or "visit_done") when the lead's pipeline has it and the
 * lead sits earlier in that pipeline. Never moves backwards or out of won/lost. Returns the move, or null.
 */
export async function advanceLead(tx: Tx, session: Session, leadId: string, stageKey: string, fields?: { nextFollowUpAt?: string | null }): Promise<MoveResult | null> {
  const [lead] = await tx.select({ pipelineId: leads.pipelineId, stageId: leads.stageId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead) return null;
  const all = await tx
    .select({ id: stages.id, key: stages.key, position: stages.position, category: stages.category })
    .from(stages)
    .where(and(eq(stages.pipelineId, lead.pipelineId), isNull(stages.deletedAt)))
    .orderBy(asc(stages.position));
  const cur = all.find((s) => s.id === lead.stageId);
  const target = all.find((s) => s.key === stageKey);
  if (!cur || !target || cur.category !== 'open' || cur.position >= target.position) return null;
  try {
    const res = await moveLeadToStage(tx, session, { leadId, toStageId: target.id, ...(fields ? { fields } : {}) });
    return res.changed ? res : null;
  } catch (e) {
    // A stage rule (e.g. a required field) or record scope blocked the move. The visit still stands.
    if (e instanceof ActionError) return null;
    throw e;
  }
}

/** Realtime fan-out and stage hooks for a move made inside a visit action. Call from after(). */
export async function afterLeadMoved(session: Session, res: MoveResult): Promise<void> {
  const ev = {
    leadId: res.leadId, code: res.leadCode, name: res.leadName, pipelineId: res.pipelineId, fromStageId: res.fromStageId,
    toStageId: res.toStageId, toStageName: res.toStageName, version: res.version, by: { id: session.userId, name: res.actorName }, undo: false,
  };
  await Promise.allSettled([
    publish(topics.board(session.orgId, res.pipelineId), 'lead.moved', ev),
    publish(topics.orgLeads(session.orgId), 'lead.moved', ev),
    publish(topics.lead(res.leadId), 'lead.moved', ev),
  ]);
  await runStageHooks({
    orgId: session.orgId, leadId: res.leadId, pipelineId: res.pipelineId, fromStageId: res.fromStageId, toStageId: res.toStageId,
    toStageKey: res.toStageKey, toCategory: res.toCategory, actorUserId: session.userId, at: Date.now(),
  });
}

/** Push the visit to the agent's calendar (mock unless Google is configured and live). Never throws. */
export async function syncVisitCalendar(tx: Tx, visitId: string): Promise<void> {
  try {
    const [v] = await tx
      .select({ id: visits.id, code: visits.code, status: visits.status, s: visits.scheduledStart, e: visits.scheduledEnd, agent: visits.agentUserId, email: users.email, client: contacts.fullName, meeting: visits.meetingPoint })
      .from(visits)
      .innerJoin(users, eq(users.id, visits.agentUserId))
      .innerJoin(contacts, eq(contacts.id, visits.contactId))
      .where(eq(visits.id, visitId))
      .limit(1);
    if (!v) return;
    const places = await tx.execute<{ t: string }>(sql`select l.title as t from ${visitListings} vl join listings l on l.id = vl.listing_id where vl.visit_id = ${visitId} order by vl.sequence`);
    const titles = (places as unknown as { t: string }[]).map((p) => p.t);
    if (v.status === 'cancelled') return void (await calendar().remove(v.id));
    await calendar().upsert({
      key: v.id,
      agentUserId: v.agent,
      agentEmail: v.email,
      title: `Site visit: ${v.client} (${v.code})`,
      description: titles.length ? `Properties: ${titles.join('; ')}` : 'Site visit',
      location: v.meeting ?? titles[0] ?? null,
      start: v.s,
      end: v.e,
      status: 'confirmed',
    });
  } catch (e) {
    console.warn('[visits] calendar sync skipped:', e instanceof Error ? e.message : e);
  }
}
