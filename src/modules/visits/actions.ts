'use server';
// Visit actions: book (2 clicks from the lead record), reschedule, cancel, confirm, no-show, check in, feedback.
import { randomBytes } from 'node:crypto';
import { after } from 'next/server';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { contacts, leads, listings, matches, tasks, users, visitFeedback, visitListings, visits } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { resolveLead } from '@/modules/leads/detail/access';
import {
  advanceLead, afterLeadMoved, cancelVisitReminders, clientReachable, confirmationText, scheduleVisitReminders,
  sendClientWhatsApp, syncVisitCalendar,
} from './core';
import { agentBusy, bookingContext, dayRoute, getVisit, istToday, leadVisits, listingVisitLeads, listVisits } from './queries';
import {
  bookVisitInput, cancelVisitInput, checkInInput, feedbackInput, NEXT_STEP_LABEL, rescheduleVisitInput, statusInput,
} from './schema';
import { CHECK_IN_RADIUS_M, canMove, distanceM, visitCode } from './service';
import { clashes, istInstant, istParts, slotLabel, timeLabel } from './slots';
import type { BookingContext, RouteDTO, VisitDTO, VisitStatus } from './types';

// ---------- reads ----------

export async function fetchBookingContext(leadId: string, agentUserId?: string, listingId?: string): Promise<BookingContext | null> {
  const session = await requireSession();
  if (!can(session, 'visits', 'create') || typeof leadId !== 'string' || leadId.length > 64) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => bookingContext(tx, session, leadId, { agentId: agentUserId, listingId }));
}

export async function fetchListingVisitLeads(listingId: string): Promise<{ id: string; code: string; name: string; score: number | null }[]> {
  const session = await requireSession();
  if (!can(session, 'visits', 'create') || !/^[0-9a-f-]{36}$/i.test(listingId)) return [];
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => listingVisitLeads(tx, session, listingId));
}

export async function fetchVisit(id: string): Promise<VisitDTO | null> {
  const session = await requireSession();
  if (typeof id !== 'string' || id.length > 64) return null;
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => getVisit(tx, session, id));
}

export async function fetchLeadVisits(leadId: string): Promise<VisitDTO[]> {
  const session = await requireSession();
  if (!can(session, 'visits', 'view')) return [];
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const lead = await resolveLead(tx, session, leadId);
    return lead ? leadVisits(tx, session, lead.id) : [];
  });
}

export async function fetchVisits(fromIso: string, toIso: string, who: 'mine' | 'team' = 'mine'): Promise<VisitDTO[]> {
  const session = await requireSession();
  const from = new Date(fromIso);
  const to = new Date(toIso);
  if (Number.isNaN(+from) || Number.isNaN(+to) || to.getTime() - from.getTime() > 62 * 86_400_000) return [];
  return listVisits(session, { from, to, who });
}

export async function fetchDayRoute(date?: string, agentId?: string): Promise<RouteDTO> {
  const session = await requireSession();
  const d = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : istToday();
  return dayRoute(session, d, agentId ?? session.userId);
}

// ---------- helpers ----------

const ACTIVE: VisitStatus[] = ['requested', 'scheduled', 'confirmed', 'checked_in'];

async function lockVisit(tx: Parameters<Parameters<typeof withOrg>[1]>[0], id: string) {
  const [v] = await tx.select().from(visits).where(and(eq(visits.id, id), isNull(visits.deletedAt))).for('update').limit(1);
  if (!v) throw new ActionError('Visit not found');
  return v;
}

function assertCanEdit(session: Awaited<ReturnType<typeof requireSession>>, v: { agentUserId: string; createdBy: string | null }, scope: string) {
  if (scope === 'own' && v.agentUserId !== session.userId && v.createdBy !== session.userId) throw new ActionError('This visit belongs to another agent');
}

async function firstName(tx: Parameters<Parameters<typeof withOrg>[1]>[0], contactId: string) {
  const [c] = await tx.select({ n: contacts.fullName }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
  return (c?.n ?? '').split(' ')[0] ?? '';
}

// ---------- book ----------

export interface BookResult {
  id: string;
  code: string;
  start: string;
  label: string;
  item: TimelineItem | null;
  stage: string | null;
  duplicate: boolean;
}

export const bookVisit = action(
  { module: 'visits', perm: 'create', input: bookVisitInput, audit: { action: 'create', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, setAudit }): Promise<BookResult> => {
    const lead = await resolveLead(tx, session, input.leadId);
    if (!lead) throw new ActionError('Lead not found');
    if (input.clientDeviceId) {
      const [dupe] = await tx.select({ id: visits.id, code: visits.code, s: visits.scheduledStart }).from(visits).where(eq(visits.clientDeviceId, input.clientDeviceId)).limit(1);
      if (dupe) return { id: dupe.id, code: dupe.code, start: dupe.s.toISOString(), label: slotLabel(dupe.s, new Date()), item: null, stage: null, duplicate: true };
    }
    const [l] = await tx.select({ owner: leads.ownerUserId }).from(leads).where(eq(leads.id, lead.id)).limit(1);
    const agentId = input.agentUserId ?? l?.owner ?? session.userId;
    const start = new Date(input.start);
    const end = new Date(start.getTime() + (input.durationMin ?? 60) * 60_000);
    const now = new Date();
    if (start.getTime() < now.getTime() - 5 * 60_000) throw new ActionError('Pick a time in the future', { start: ['In the past'] });
    if (!input.force) {
      const busy = await agentBusy(tx, agentId, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000));
      if (clashes(start, end, busy)) throw new ActionError('The agent already has a visit at that time. Pick another slot.', { start: ['Clashes with another visit'] });
    }
    const listingIds = [...new Set(input.listingIds ?? [])];
    const found = listingIds.length
      ? await tx.select({ id: listings.id, code: listings.code, title: listings.title }).from(listings).where(and(inArray(listings.id, listingIds), isNull(listings.deletedAt)))
      : [];
    const ordered = listingIds.map((id) => found.find((f) => f.id === id)).filter((x): x is (typeof found)[number] => !!x);
    const [revisits] = await tx.select({ n: sql<number>`count(*)::int` }).from(visits).where(and(eq(visits.leadId, lead.id), eq(visits.status, 'completed'), isNull(visits.deletedAt)));

    let row: { id: string; code: string; token: string | null } | undefined;
    for (let attempt = 0; attempt < 5 && !row; attempt++) {
      const code = visitCode(now);
      const [taken] = await tx.select({ id: visits.id }).from(visits).where(eq(visits.code, code)).limit(1);
      if (taken) continue;
      [row] = await tx
        .insert(visits)
        .values({
          organisationId: session.orgId,
          code,
          type: input.type ?? 'site_visit',
          status: 'scheduled',
          leadId: lead.id,
          contactId: lead.contactId,
          agentUserId: agentId,
          scheduledStart: start,
          scheduledEnd: end,
          meetingPoint: input.meetingPoint ?? null,
          keyPickupNote: input.keyPickupNote ?? null,
          bookedVia: 'crm',
          rescheduleToken: randomBytes(16).toString('base64url'),
          revisitNumber: (revisits?.n ?? 0) + 1,
          clientDeviceId: input.clientDeviceId ?? null,
          createdBy: session.userId,
          updatedBy: session.userId,
        })
        .returning({ id: visits.id, code: visits.code, token: visits.rescheduleToken });
    }
    if (!row) throw new ActionError('Could not create a visit code, please try again');
    if (ordered.length) {
      await tx.insert(visitListings).values(ordered.map((li, i) => ({ organisationId: session.orgId, visitId: row.id, listingId: li.id, sequence: i + 1 })));
    }
    const reachable = await clientReachable(tx, lead.contactId);
    await scheduleVisitReminders(tx, { id: row.id, orgId: session.orgId, agentUserId: agentId, contactId: lead.contactId, start, clientReachable: reachable }, now);
    const startIso = start.toISOString();
    await tx.update(leads).set({ nextFollowUpAt: sql`least(coalesce(${leads.nextFollowUpAt}, ${startIso}::timestamptz), ${startIso}::timestamptz)` }).where(eq(leads.id, lead.id));
    const moved = await advanceLead(tx, session, lead.id, 'visit_scheduled', { nextFollowUpAt: startIso });

    const [agent] = await tx.select({ name: users.fullName }).from(users).where(eq(users.id, agentId)).limit(1);
    const label = slotLabel(start, now);
    const item = await recordActivity(tx, {
      orgId: session.orgId,
      type: 'visit',
      subjectType: 'lead',
      subjectId: lead.id,
      leadId: lead.id,
      contactId: lead.contactId,
      listingId: ordered[0]?.id ?? null,
      actorUserId: session.userId,
      title: `Site visit booked for ${label}${ordered.length ? `: ${ordered.map((o) => o.code).join(', ')}` : ''}`,
      body: input.note ?? null,
      meta: { visitId: row.id, code: row.code, start: startIso, agentUserId: agentId, agentName: agent?.name ?? null, listingIds: ordered.map((o) => o.id) },
      refTable: 'visits',
      refId: row.id,
    });
    setAudit({ entityId: row.id, summary: `Booked ${row.code} for ${label}` });
    const fn = await firstName(tx, lead.contactId);
    const msg = confirmationText({ firstName: fn, start, places: ordered.map((o) => o.title), agentName: agent?.name ?? 'our agent', token: row.token }, now);
    const visitId = row.id;
    after(async () => {
      await publishActivity(session.orgId, item).catch(() => {});
      if (moved) await afterLeadMoved(session, moved).catch(() => {});
      await withOrg({ orgId: session.orgId }, (t) => syncVisitCalendar(t, visitId)).catch(() => {});
      if (reachable) await sendClientWhatsApp({ orgId: session.orgId, contactId: lead.contactId, text: msg });
    });
    return { id: row.id, code: row.code, start: startIso, label, item, stage: moved?.toStageName ?? null, duplicate: false };
  },
);

// ---------- reschedule / cancel / status ----------

export const rescheduleVisit = action(
  { module: 'visits', perm: 'edit', input: rescheduleVisitInput, audit: { action: 'update', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, scope, setAudit }) => {
    const v = await lockVisit(tx, input.id);
    assertCanEdit(session, v, scope);
    if (!ACTIVE.includes(v.status as VisitStatus) || v.status === 'checked_in') throw new ActionError('Only upcoming visits can be moved');
    const start = new Date(input.start);
    const dur = input.durationMin ? input.durationMin * 60_000 : v.scheduledEnd.getTime() - v.scheduledStart.getTime();
    const end = new Date(start.getTime() + dur);
    if (start.getTime() < Date.now() - 5 * 60_000) throw new ActionError('Pick a time in the future');
    if (!input.force) {
      const busy = await agentBusy(tx, v.agentUserId, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000), v.id);
      if (clashes(start, end, busy)) throw new ActionError('The agent already has a visit at that time. Pick another slot.');
    }
    await tx.update(visits).set({ scheduledStart: start, scheduledEnd: end, status: 'scheduled', confirmedAt: null, updatedBy: session.userId, updatedAt: new Date() }).where(eq(visits.id, v.id));
    await scheduleVisitReminders(tx, { id: v.id, orgId: session.orgId, agentUserId: v.agentUserId, contactId: v.contactId, start, clientReachable: await clientReachable(tx, v.contactId) });
    const label = slotLabel(start, new Date());
    const item = v.leadId
      ? await recordActivity(tx, {
          orgId: session.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId,
          actorUserId: session.userId, title: `Visit ${v.code} moved to ${label}`, meta: { visitId: v.id, from: v.scheduledStart.toISOString(), to: start.toISOString() },
          refTable: 'visits', refId: v.id,
        })
      : null;
    setAudit({ entityId: v.id, summary: `Moved ${v.code} to ${label}`, changes: { start: { from: v.scheduledStart.toISOString(), to: start.toISOString() } } });
    after(async () => {
      if (item) await publishActivity(session.orgId, item).catch(() => {});
      await withOrg({ orgId: session.orgId }, (t) => syncVisitCalendar(t, v.id)).catch(() => {});
    });
    return { id: v.id, start: start.toISOString(), label };
  },
);

export const cancelVisit = action(
  { module: 'visits', perm: 'edit', input: cancelVisitInput, audit: { action: 'update', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, scope, setAudit }) => {
    const v = await lockVisit(tx, input.id);
    assertCanEdit(session, v, scope);
    if (!canMove(v.status as VisitStatus, 'cancelled')) throw new ActionError('This visit can no longer be cancelled');
    await tx.update(visits).set({ status: 'cancelled', cancelReason: input.reason ?? null, updatedBy: session.userId, updatedAt: new Date() }).where(eq(visits.id, v.id));
    await cancelVisitReminders(tx, v.id);
    const item = v.leadId
      ? await recordActivity(tx, {
          orgId: session.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId,
          actorUserId: session.userId, title: `Visit ${v.code} cancelled`, body: input.reason ?? null, meta: { visitId: v.id }, refTable: 'visits', refId: v.id,
        })
      : null;
    setAudit({ entityId: v.id, summary: `Cancelled ${v.code}` });
    after(async () => {
      if (item) await publishActivity(session.orgId, item).catch(() => {});
      await withOrg({ orgId: session.orgId }, (t) => syncVisitCalendar(t, v.id)).catch(() => {});
    });
    return { id: v.id };
  },
);

/** Confirm (client said yes) or mark no-show. A no-show cancels reminders and queues a call back for tomorrow. */
export const setVisitStatus = action(
  { module: 'visits', perm: 'edit', input: statusInput, audit: { action: 'update', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, scope, setAudit }) => {
    const v = await lockVisit(tx, input.id);
    assertCanEdit(session, v, scope);
    if (!canMove(v.status as VisitStatus, input.status)) throw new ActionError(`A ${v.status.replace('_', ' ')} visit cannot be marked ${input.status.replace('_', ' ')}`);
    const now = new Date();
    await tx.update(visits).set({ status: input.status, ...(input.status === 'confirmed' ? { confirmedAt: now } : {}), updatedBy: session.userId, updatedAt: now }).where(eq(visits.id, v.id));
    let item: TimelineItem | null = null;
    if (input.status === 'no_show') {
      await cancelVisitReminders(tx, v.id);
      if (v.leadId) {
        const p = istParts(now);
        await tx.insert(tasks).values({
          organisationId: session.orgId, type: 'callback', title: `Call back: missed visit ${v.code}`, assigneeId: v.agentUserId, leadId: v.leadId,
          contactId: v.contactId, dueAt: istInstant(p.y, p.m, p.day + 1, 11), source: 'visit_followup', createdBy: session.userId,
        });
      }
    }
    if (v.leadId) {
      item = await recordActivity(tx, {
        orgId: session.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId, actorUserId: session.userId,
        title: input.status === 'confirmed' ? `Client confirmed visit ${v.code}` : `Client did not turn up for ${v.code}`, meta: { visitId: v.id, status: input.status },
        refTable: 'visits', refId: v.id,
      });
    }
    setAudit({ entityId: v.id, summary: `${v.code}: ${input.status}` });
    after(async () => {
      if (item) await publishActivity(session.orgId, item).catch(() => {});
    });
    return { id: v.id, status: input.status };
  },
);

// ---------- check in ----------

export const checkInVisit = action(
  { module: 'visits', perm: 'edit', input: checkInInput, audit: { action: 'update', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, scope, setAudit }) => {
    const v = await lockVisit(tx, input.id);
    assertCanEdit(session, v, scope);
    // Idempotent: an offline queue may replay the same check-in.
    if (v.checkInAt) return { id: v.id, at: v.checkInAt.toISOString(), distanceM: v.checkInDistanceM, far: (v.checkInDistanceM ?? 0) > CHECK_IN_RADIUS_M, replay: true };
    if (!canMove(v.status as VisitStatus, 'checked_in')) throw new ActionError('This visit is not open for check-in');
    const at = input.at ? new Date(input.at) : new Date();
    let dist: number | null = null;
    if (input.lat != null && input.lng != null) {
      const pts = (await tx.execute<{ lat: string; lng: string }>(sql`
        select li.lat, li.lng from visit_listings vl join listings li on li.id = vl.listing_id
        where vl.visit_id = ${v.id} and li.lat is not null and li.lng is not null order by vl.sequence`)) as unknown as { lat: string; lng: string }[];
      if (pts.length) dist = Math.min(...pts.map((p) => distanceM({ lat: input.lat!, lng: input.lng! }, { lat: Number(p.lat), lng: Number(p.lng) })));
    }
    await tx
      .update(visits)
      .set({ status: 'checked_in', checkInAt: at, checkInLat: input.lat, checkInLng: input.lng, checkInDistanceM: dist, updatedBy: session.userId, updatedAt: new Date() })
      .where(eq(visits.id, v.id));
    // The missed-visit alert is no longer needed.
    await tx.execute(sql`update reminders set status = 'cancelled' where entity_type = 'visit_missed' and entity_id = ${v.id} and status = 'pending'`);
    const far = dist != null && dist > CHECK_IN_RADIUS_M;
    const item = v.leadId
      ? await recordActivity(tx, {
          orgId: session.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId, actorUserId: session.userId,
          title: `Checked in at ${timeLabel(at)} for ${v.code}`,
          body: dist == null ? 'Location not shared' : far ? `${dist} m from the property` : null,
          meta: { visitId: v.id, distanceM: dist, far }, refTable: 'visits', refId: v.id, occurredAt: at,
        })
      : null;
    setAudit({ entityId: v.id, summary: `Checked in ${v.code}${dist != null ? ` (${dist} m)` : ''}` });
    after(async () => {
      if (item) await publishActivity(session.orgId, item).catch(() => {});
    });
    return { id: v.id, at: at.toISOString(), distanceM: dist, far, replay: false };
  },
);

// ---------- feedback ----------

export const submitVisitFeedback = action(
  { module: 'visits', perm: 'edit', input: feedbackInput, audit: { action: 'update', entityType: 'visits' }, tags: ['visits'] },
  async ({ tx, session, input, scope, setAudit }) => {
    const v = await lockVisit(tx, input.id);
    assertCanEdit(session, v, scope);
    if (v.status === 'completed') throw new ActionError('Feedback for this visit is already in');
    if (!canMove(v.status as VisitStatus, 'completed')) throw new ActionError('This visit cannot take feedback');
    const now = new Date();
    const vl = await tx.select({ id: visitListings.id, listingId: visitListings.listingId }).from(visitListings).where(eq(visitListings.visitId, v.id));
    const known = new Map(vl.map((x) => [x.id, x.listingId]));
    const items = (input.items ?? []).filter((i) => known.has(i.visitListingId));
    const shownIds = items.filter((i) => i.shown).map((i) => known.get(i.visitListingId)).filter((x): x is string => !!x);
    const nextStep = input.nextStep ?? 'thinking';
    const rows = items.filter((i) => i.shown).map((i) => ({
      organisationId: session.orgId, visitId: v.id, listingId: known.get(i.visitListingId) ?? null, submittedBy: 'agent', interestLevel: i.interestLevel ?? null,
      liked: i.liked ?? null, disliked: i.disliked ?? null, budgetReaction: i.budgetReaction ?? null, nextStep, closeProbability: input.closeProbability ?? null,
      comments: input.comments ?? null, sharedWithOwner: !!input.shareWithOwner, createdBy: session.userId,
    }));
    // Always keep one row so the visit has a verdict even when no listing was attached.
    if (!rows.length) rows.push({ organisationId: session.orgId, visitId: v.id, listingId: null, submittedBy: 'agent', interestLevel: null, liked: null, disliked: null, budgetReaction: null, nextStep, closeProbability: input.closeProbability ?? null, comments: input.comments ?? null, sharedWithOwner: false, createdBy: session.userId });
    await tx.insert(visitFeedback).values(rows);
    for (const i of items) await tx.update(visitListings).set({ status: i.shown ? 'shown' : 'skipped' }).where(eq(visitListings.id, i.visitListingId));
    if (v.leadId) await (await import('@/modules/workflows')).emitEvent(tx, session.orgId, { type: 'visit_completed', leadId: v.leadId, data: { visitId: v.id } });
    await tx.update(visits).set({ status: 'completed', checkOutAt: now, checkInAt: v.checkInAt ?? null, updatedBy: session.userId, updatedAt: now }).where(eq(visits.id, v.id));
    await cancelVisitReminders(tx, v.id);
    if (shownIds.length) {
      await tx.update(listings).set({ lastVisitedAt: now, visitCount: sql`${listings.visitCount} + 1` }).where(inArray(listings.id, shownIds));
    }
    let moved = null;
    let followUpId: string | null = null;
    if (v.leadId) {
      await tx.update(leads).set({ visitsCount: sql`${leads.visitsCount} + 1` }).where(eq(leads.id, v.leadId));
      if (shownIds.length) {
        await tx.update(matches).set({ status: 'visited' }).where(and(eq(matches.leadId, v.leadId), inArray(matches.listingId, shownIds)));
      }
      moved = await advanceLead(tx, session, v.leadId, 'visit_done');
      if (nextStep !== 'not_interested') {
        const p = istParts(now);
        const due = input.followUpAt ? new Date(input.followUpAt) : istInstant(p.y, p.m, p.day + 1, 11);
        const [t] = await tx
          .insert(tasks)
          .values({
            organisationId: session.orgId, type: 'follow_up', title: `Follow up after visit ${v.code}: ${NEXT_STEP_LABEL[nextStep].toLowerCase()}`,
            assigneeId: v.agentUserId, leadId: v.leadId, contactId: v.contactId, listingId: shownIds[0] ?? null, dueAt: due, source: 'visit_followup',
            createdBy: session.userId,
          })
          .returning({ id: tasks.id });
        followUpId = t!.id;
        await tx.update(leads).set({ nextFollowUpAt: due }).where(eq(leads.id, v.leadId));
      }
    }
    const avg = rows.filter((r) => r.interestLevel != null);
    const interest = avg.length ? Math.round((avg.reduce((s, r) => s + (r.interestLevel ?? 0), 0) / avg.length) * 10) / 10 : null;
    const item = v.leadId
      ? await recordActivity(tx, {
          orgId: session.orgId, type: 'visit', subjectType: 'lead', subjectId: v.leadId, leadId: v.leadId, contactId: v.contactId, actorUserId: session.userId,
          title: `Site visit done (${v.code}): ${NEXT_STEP_LABEL[nextStep]}`,
          body: [interest != null ? `Interest ${interest} of 5` : null, input.comments ?? null].filter(Boolean).join('. ') || null,
          meta: { visitId: v.id, nextStep, interest, shown: shownIds.length, closeProbability: input.closeProbability ?? null },
          refTable: 'visits', refId: v.id, listingId: shownIds[0] ?? null,
        })
      : null;
    setAudit({ entityId: v.id, summary: `Feedback for ${v.code}: ${NEXT_STEP_LABEL[nextStep]}` });
    after(async () => {
      if (item) await publishActivity(session.orgId, item).catch(() => {});
      if (moved) await afterLeadMoved(session, moved).catch(() => {});
      if (v.leadId) await (await import('@/modules/conversions/jobs')).trackConversion(session.orgId, { event: 'visit_done', leadId: v.leadId, refId: v.id }).catch(() => {}); // M11: offline conversion
    });
    return { id: v.id, stage: moved?.toStageName ?? null, followUpId };
  },
);
