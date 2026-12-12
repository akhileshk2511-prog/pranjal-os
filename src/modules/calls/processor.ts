// Telephony event processor. One entry point for the mock (pg-boss `telephony.event`) and provider webhooks.
// Idempotent: late or duplicate events after a call has ended are no-ops; recordings are stored once.
import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import { activities, callRecordings, calls, contacts, dispositions, leads, media, organisations, trackingNumbers, users } from '@/db/schema';
import { telephony } from '@/integrations/telephony';
import type { TelephonyEvent } from '@/integrations/telephony/types';
import { storage } from '@/integrations/storage';
import { publish, topics } from '@/lib/realtime/server';
import { createMissedCallCallbackTask } from '@/modules/tasks/hooks';
import { publishActivity, recordActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { CALL_UPDATED_EVENT, type CallUpdate } from './events';
import { callTitle, formatDuration, isTerminal, nextStatus, outcomeFor, phoneDigits, recordingPath, type CallStatus } from './service';

type CallRow = typeof calls.$inferSelect;

export class CallNotReadyError extends Error {
  constructor(id: string) {
    super(`Call ${id} is not committed yet`);
    this.name = 'CallNotReadyError';
  }
}

export interface ProcessResult {
  callId: string | null;
  status: CallStatus | null;
  applied: boolean;
}

/** Processes one event. Throws CallNotReadyError for an outbound event that beat its call row (pg-boss retries). */
export async function processTelephonyEvent(event: TelephonyEvent): Promise<ProcessResult> {
  const owner = ownerDb();
  const [found] = event.providerCallId
    ? await owner
        .select({ id: calls.id, orgId: calls.organisationId })
        .from(calls)
        .where(and(eq(calls.provider, event.provider), eq(calls.providerCallId, event.providerCallId)))
        .limit(1)
    : [];

  let callId = found?.id ?? null;
  let orgId = found?.orgId ?? event.orgId ?? null;

  if (!callId) {
    if (event.direction === 'outbound') {
      // The click-to-call transaction may not have committed yet. Retry unless the event is stale.
      if (Date.now() - new Date(event.at).getTime() < 120_000) throw new CallNotReadyError(event.providerCallId);
      return { callId: null, status: null, applied: false };
    }
    if (event.type === 'recording.ready') return { callId: null, status: null, applied: false };
    const created = await createInboundCall(event);
    if (!created) return { callId: null, status: null, applied: false };
    callId = created.callId;
    orgId = created.orgId;
  }

  const after: (() => Promise<void>)[] = [];
  const res = await withOrg({ orgId: orgId!, userId: null }, async (tx) => {
    // Lock the row: provider events for one call can be processed at the same time, and the last commit must not
    // move a finished call back to an earlier status.
    const [call] = await tx.select().from(calls).where(eq(calls.id, callId!)).limit(1).for('update');
    if (!call) return { callId, status: null, applied: false } satisfies ProcessResult;
    if (event.type === 'recording.ready') {
      const applied = await storeRecording(tx, call, event, after);
      return { callId, status: call.status, applied };
    }
    return applyStatusEvent(tx, call, event, after);
  });
  for (const fn of after) await fn().catch((e) => console.error('[telephony] post-commit', e));
  return res;
}

async function applyStatusEvent(tx: Tx, call: CallRow, event: TelephonyEvent, after: (() => Promise<void>)[]): Promise<ProcessResult> {
  // An end event that reports talk time proves the call was answered, even if the answered event is still in
  // flight (events for one call can be processed out of order under load).
  const talkedInEnd = event.type === 'call.ended' && (event.talkSeconds ?? 0) > 0;
  const answered = !!call.answeredAt || event.type === 'call.answered' || talkedInEnd;
  const next = nextStatus(call.status, event, !!call.answeredAt || talkedInEnd);
  if (!next) return { callId: call.id, status: call.status, applied: false };
  const at = new Date(event.at);
  const patch: Partial<typeof calls.$inferInsert> = { status: next };
  if (!call.startedAt) patch.startedAt = at;
  if (event.type === 'call.answered') patch.answeredAt = at;
  else if (talkedInEnd && !call.answeredAt) patch.answeredAt = new Date(at.getTime() - (event.talkSeconds ?? 0) * 1000);
  if (isTerminal(next)) {
    patch.endedAt = at;
    const started = call.startedAt ?? at;
    patch.durationSeconds = event.durationSeconds ?? Math.max(0, Math.round((at.getTime() - started.getTime()) / 1000));
    patch.talkSeconds = event.talkSeconds ?? (answered && call.answeredAt ? Math.max(0, Math.round((at.getTime() - call.answeredAt.getTime()) / 1000)) : 0);
  }
  await tx.update(calls).set(patch).where(eq(calls.id, call.id));
  const merged: CallRow = { ...call, ...(patch as Partial<CallRow>) };

  // First connected call stops the first-contact SLA clock.
  if (call.leadId && (next === 'in_progress' || (talkedInEnd && !call.answeredAt))) await markFirstContact(tx, call.leadId, patch.answeredAt ?? at);

  if (isTerminal(next)) {
    const item = await upsertCallActivity(tx, merged);
    if (item) after.push(() => publishActivity(call.organisationId, item));
    if (next === 'missed') {
      const assignee = call.userId ?? (call.leadId ? await leadOwner(tx, call.leadId) : null) ?? (await anyManager(tx));
      if (assignee) {
        const name = call.contactId ? await contactName(tx, call.contactId) : null;
        await createMissedCallCallbackTask(tx, { orgId: call.organisationId, assigneeId: assignee, leadId: call.leadId, contactId: call.contactId, callerName: name, at });
      }
    }
  }
  after.push(() => broadcast(merged));
  return { callId: call.id, status: next, applied: true };
}

export async function markFirstContact(tx: Tx, leadId: string, at: Date = new Date()): Promise<void> {
  const iso = at.toISOString();
  await tx
    .update(leads)
    .set({
      firstContactedAt: sql`coalesce(${leads.firstContactedAt}, ${iso}::timestamptz)`,
      timeToFirstContactSeconds: sql`coalesce(${leads.timeToFirstContactSeconds}, greatest(0, extract(epoch from ${iso}::timestamptz - ${leads.createdAt}))::int)`,
      status: sql`case when ${leads.status} = 'new' then 'open'::lead_status else ${leads.status} end`,
    })
    .where(eq(leads.id, leadId));
}

/** One timeline entry per call (refTable calls). Created when the call ends; later updates rewrite its meta. */
export async function upsertCallActivity(tx: Tx, call: CallRow): Promise<TimelineItem | null> {
  const subjectLead = call.leadId;
  if (!subjectLead) return null;
  const [rec] = await tx.select({ id: callRecordings.id, d: callRecordings.durationSeconds }).from(callRecordings).where(eq(callRecordings.callId, call.id)).limit(1);
  const [disp] = call.dispositionId ? await tx.select({ key: dispositions.key, label: dispositions.label }).from(dispositions).where(eq(dispositions.id, call.dispositionId)).limit(1) : [];
  const meta = callMeta(call, rec ? { durationSeconds: rec.d } : null, {
    ...(disp ? { disposition: disp.key, dispositionLabel: disp.label } : {}),
    ...(call.nextStep ? { nextStep: call.nextStep } : {}),
    ...(call.isExternalLog ? { logged: true } : {}),
  });
  const [existing] = await tx.select({ id: activities.id }).from(activities).where(and(eq(activities.refTable, 'calls'), eq(activities.refId, call.id))).limit(1);
  const title = disp ? `${callTitle(call.direction, call.status)} (${disp.label})` : callTitle(call.direction, call.status);
  const body = call.notes ?? null;
  if (existing) {
    await tx.update(activities).set({ title, meta, body }).where(eq(activities.id, existing.id));
    return loadTimelineItem(tx, existing.id);
  }
  return recordActivity(tx, {
    orgId: call.organisationId,
    type: 'call',
    subjectType: 'lead',
    subjectId: subjectLead,
    leadId: subjectLead,
    contactId: call.contactId,
    actorUserId: call.userId,
    title,
    body,
    meta,
    refTable: 'calls',
    refId: call.id,
    occurredAt: call.startedAt ?? call.createdAt,
  });
}

export function callMeta(call: Pick<CallRow, 'id' | 'direction' | 'status' | 'durationSeconds' | 'talkSeconds' | 'isInstaCall' | 'queueId' | 'dispositionId'>, rec: { durationSeconds: number | null } | null, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    callId: call.id,
    direction: call.direction,
    status: call.status,
    outcome: outcomeFor(call.status),
    durationSec: call.durationSeconds ?? 0,
    talkSec: call.talkSeconds ?? 0,
    duration: formatDuration(call.talkSeconds ?? call.durationSeconds),
    ...(call.isInstaCall ? { insta: true } : {}),
    ...(call.queueId ? { queueId: call.queueId } : {}),
    ...(rec ? { recordingUrl: recordingPath(call.id), recordingSec: rec.durationSeconds ?? null } : {}),
    ...extra,
  };
}

export async function loadTimelineItem(tx: Tx, activityId: string): Promise<TimelineItem | null> {
  const [r] = await tx
    .select({ a: activities, actorName: users.fullName })
    .from(activities)
    .leftJoin(users, eq(users.id, activities.actorUserId))
    .where(eq(activities.id, activityId))
    .limit(1);
  if (!r) return null;
  const a = r.a;
  return {
    id: a.id,
    type: a.type,
    title: a.title,
    body: a.body,
    meta: a.meta,
    occurredAt: a.occurredAt.toISOString(),
    isPinned: a.isPinned,
    actorUserId: a.actorUserId,
    actorName: r.actorName ?? null,
    leadId: a.leadId,
    refTable: a.refTable,
    refId: a.refId,
  };
}

async function storeRecording(tx: Tx, call: CallRow, event: TelephonyEvent, after: (() => Promise<void>)[]): Promise<boolean> {
  if (!event.recordingUrl) return false;
  const [have] = await tx.select({ id: callRecordings.id }).from(callRecordings).where(eq(callRecordings.callId, call.id)).limit(1);
  if (have) return false;
  let mediaId: string | null = null;
  try {
    const file = await telephony(call.provider).fetchRecording(event.recordingUrl);
    const key = `${call.organisationId}/calls/${call.id}.wav`;
    const stored = await storage().put('recordings', key, file.body, { contentType: file.contentType, immutable: true });
    const [m] = await tx
      .insert(media)
      .values({
        organisationId: call.organisationId,
        kind: 'audio',
        bucket: 'recordings',
        storageKey: stored.key,
        isPublic: false,
        originalName: `call-${call.id}.wav`,
        mime: file.contentType,
        sizeBytes: stored.size,
        durationSeconds: event.recordingDurationSeconds ?? null,
      })
      .returning({ id: media.id });
    mediaId = m!.id;
  } catch (e) {
    // Keep the provider URL; the recording route can stream it later.
    console.error('[telephony] recording fetch failed', e);
  }
  await tx.insert(callRecordings).values({
    organisationId: call.organisationId,
    callId: call.id,
    mediaId,
    providerUrl: event.recordingUrl,
    durationSeconds: event.recordingDurationSeconds ?? null,
  });
  if (isTerminal(call.status)) {
    const item = await upsertCallActivity(tx, call);
    if (item) after.push(() => publishActivity(call.organisationId, item));
  }
  after.push(() => broadcast({ ...call }, true));
  after.push(async () => void (await (await import('@/lib/jobs')).enqueue('call.post', { orgId: call.organisationId, callId: call.id }, { startAfter: 2 }))); // M15: transcript pipeline
  return true;
}

export async function broadcast(call: CallRow, recording = false): Promise<void> {
  const data: CallUpdate = {
    callId: call.id,
    status: call.status,
    direction: call.direction,
    leadId: call.leadId,
    queueItemId: call.queueItemId,
    answeredAt: call.answeredAt?.toISOString() ?? null,
    endedAt: call.endedAt?.toISOString() ?? null,
    durationSeconds: call.durationSeconds,
    talkSeconds: call.talkSeconds,
    hasRecording: recording,
  };
  if (call.userId) await publish(topics.user(call.userId), CALL_UPDATED_EVENT, data);
  if (call.leadId) await publish(topics.lead(call.leadId), CALL_UPDATED_EVENT, data);
}

// ---------- inbound ----------

async function resolveInboundOrg(event: TelephonyEvent): Promise<{ orgId: string; trackingNumberId: string | null; campaignId: string | null } | null> {
  const owner = ownerDb();
  const toDigits = phoneDigits(event.to);
  const nums = await owner
    .select({ id: trackingNumbers.id, orgId: trackingNumbers.organisationId, number: trackingNumbers.number, campaignId: trackingNumbers.campaignId })
    .from(trackingNumbers)
    .where(and(isNull(trackingNumbers.deletedAt), eq(trackingNumbers.isActive, true)));
  const tn = nums.find((n) => phoneDigits(n.number) === toDigits && (!event.orgId || n.orgId === event.orgId));
  if (tn) return { orgId: tn.orgId, trackingNumberId: tn.id, campaignId: tn.campaignId };
  if (event.orgId) return { orgId: event.orgId, trackingNumberId: null, campaignId: null };
  const slug = process.env.SITE_ORG_SLUG ?? 'pranjal-properties';
  const [org] = await owner.select({ id: organisations.id }).from(organisations).where(eq(organisations.slug, slug)).limit(1);
  return org ? { orgId: org.id, trackingNumberId: null, campaignId: null } : null;
}

async function createInboundCall(event: TelephonyEvent): Promise<{ callId: string; orgId: string } | null> {
  const org = await resolveInboundOrg(event);
  if (!org) return null;
  const key = phoneDigits(event.from);
  if (key.length !== 10) return null;

  // Find the caller's contact and open lead; capture a new lead when the number is unknown.
  let link = await withOrg({ orgId: org.orgId, userId: null }, (tx) => findLeadByPhone(tx, key));
  if (!link) {
    const { captureLead } = await import('@/modules/leads/capture');
    const r = await captureLead({
      orgId: org.orgId,
      source: 'phone',
      sourceDetail: event.type === 'call.missed' ? 'Missed call' : 'Inbound call',
      kind: 'call_click',
      name: 'Inbound caller',
      phone: `+91${key}`,
      ...(org.campaignId ? { campaignId: org.campaignId } : {}),
      consentSource: 'inbound_call',
      consent: { purposes: ['data_processing', 'transactional'] },
    });
    link = { leadId: r.leadId, contactId: r.contactId, ownerUserId: r.ownerUserId };
  }
  const agentFromRaw = typeof event.raw?.agentUserId === 'string' ? event.raw.agentUserId : null;
  const callId = await withOrg({ orgId: org.orgId, userId: null }, async (tx) => {
    const ins = await tx
      .insert(calls)
      .values({
        organisationId: org.orgId,
        leadId: link!.leadId,
        contactId: link!.contactId,
        userId: agentFromRaw ?? link!.ownerUserId,
        direction: 'inbound',
        status: 'queued',
        provider: event.provider,
        providerCallId: event.providerCallId,
        fromNumber: `+91${key}`,
        toNumber: event.to,
        masked: true,
        trackingNumberId: org.trackingNumberId,
        startedAt: new Date(event.at),
      })
      .onConflictDoNothing()
      .returning({ id: calls.id });
    if (ins[0]) return ins[0].id;
    const [again] = await tx.select({ id: calls.id }).from(calls).where(and(eq(calls.provider, event.provider), eq(calls.providerCallId, event.providerCallId))).limit(1);
    return again?.id ?? null;
  });
  return callId ? { callId, orgId: org.orgId } : null;
}

export async function findLeadByPhone(tx: Tx, key: string): Promise<{ leadId: string; contactId: string; ownerUserId: string | null } | null> {
  const [c] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.phoneNormalized, key), isNull(contacts.deletedAt)))
    .limit(1);
  if (!c) return null;
  const [l] = await tx
    .select({ id: leads.id, owner: leads.ownerUserId })
    .from(leads)
    .where(and(eq(leads.contactId, c.id), isNull(leads.deletedAt)))
    .orderBy(sql`case when ${leads.status} in ('new','open') then 0 else 1 end`, desc(leads.createdAt))
    .limit(1);
  if (!l) return null;
  return { leadId: l.id, contactId: c.id, ownerUserId: l.owner };
}

async function leadOwner(tx: Tx, leadId: string): Promise<string | null> {
  const [l] = await tx.select({ o: leads.ownerUserId, p: leads.presalesUserId }).from(leads).where(eq(leads.id, leadId)).limit(1);
  return l?.o ?? l?.p ?? null;
}

async function contactName(tx: Tx, contactId: string): Promise<string | null> {
  const [c] = await tx.select({ n: contacts.fullName }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
  return c?.n ?? null;
}

async function anyManager(tx: Tx): Promise<string | null> {
  const rows = await tx.execute<{ id: string }>(sql`
    select u.id from users u join roles r on r.id = u.role_id
    where u.deleted_at is null and u.is_active and r.key in ('sales_manager', 'director')
    order by case r.key when 'sales_manager' then 0 else 1 end, u.created_at limit 1`);
  return rows[0]?.id ?? null;
}

