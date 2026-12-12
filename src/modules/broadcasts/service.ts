// Broadcasts: a template sent to an audience, with consent and opt-out checks at build time and again at send time.
// The audience is frozen into a static segment and broadcast_recipients when the broadcast is created, so the
// count you approve is the count that goes out (minus anyone who opts out in between).
import 'server-only';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { broadcastRecipients, broadcasts, messageTemplates, organisations, segmentMembers, segments, users } from '@/db/schema';
import { inPromotionalWindow, validateSmsSend } from '@/integrations/sms';
import { SKIP_LABEL, type OutChannel, type Purpose, type SkipReason } from '@/modules/outbound/eligibility';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { firstNameOf, renderTemplate, templateParams, type MergeContext } from '@/modules/templates/render';
import { resolveAudience, type AudienceMember } from './audience';
import type { Audience } from './schema';

type TemplateRow = typeof messageTemplates.$inferSelect;

export function purposeOf(t: Pick<TemplateRow, 'category'>): Purpose {
  return t.category === 'marketing' ? 'marketing' : 'service';
}

export interface AudiencePreview {
  total: number;
  eligible: number;
  skipped: Partial<Record<SkipReason, number>>;
  sample: { name: string; body: string }[];
}

export async function checkAll(tx: Tx, channel: OutChannel, purpose: Purpose, members: AudienceMember[]) {
  const out = new Map<string, { ok: true; name: string; firstName: string | null; address: string } | { ok: false; reason: SkipReason }>();
  for (let i = 0; i < members.length; i += 1000) {
    const chunk = members.slice(i, i + 1000);
    const facts = await loadFacts(tx, channel, chunk.map((m) => m.contactId));
    for (const m of chunk) {
      const f = facts.get(m.contactId);
      const e = eligibilityOf(channel, purpose, f);
      out.set(m.contactId, e.ok ? { ok: true, name: f!.fullName, firstName: f!.firstName ?? firstNameOf(f!.fullName), address: f!.address! } : e);
    }
  }
  return out;
}

export async function previewAudience(tx: Tx, input: { channel: OutChannel; template: TemplateRow | null; audience: Audience; ctx: MergeContext }): Promise<AudiencePreview> {
  const members = await resolveAudience(tx, input.audience);
  const checks = await checkAll(tx, input.channel, input.template ? purposeOf(input.template) : 'marketing', members);
  const skipped: AudiencePreview['skipped'] = {};
  const sample: AudiencePreview['sample'] = [];
  let eligible = 0;
  for (const c of checks.values()) {
    if (c.ok) {
      eligible += 1;
      if (sample.length < 3 && input.template) sample.push({ name: c.name, body: renderTemplate(input.template.body, { ...input.ctx, 'contact.firstName': c.firstName, 'contact.fullName': c.name }, input.template.variables) });
    } else skipped[c.reason] = (skipped[c.reason] ?? 0) + 1;
  }
  return { total: members.length, eligible, skipped, sample };
}

export async function senderContext(tx: Tx, orgId: string, userId: string | null): Promise<MergeContext> {
  const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
  const [u] = userId ? await tx.select({ name: users.fullName, phone: users.phone }).from(users).where(eq(users.id, userId)).limit(1) : [];
  return { 'org.name': org?.name ?? 'Pranjal Properties', 'agent.fullName': u?.name ?? null, 'agent.firstName': firstNameOf(u?.name), 'agent.phone': u?.phone ?? null };
}

export async function createBroadcast(
  tx: Tx,
  actor: { orgId: string; userId: string },
  input: { name: string; channel: 'whatsapp' | 'sms'; template: TemplateRow; audience: Audience; audienceLabel: string; scheduledAt: Date | null; throttlePerMinute: number },
) {
  const members = await resolveAudience(tx, input.audience);
  const [seg] = await tx
    .insert(segments)
    .values({
      organisationId: actor.orgId,
      createdBy: actor.userId,
      name: `Broadcast audience: ${input.name}`,
      entity: 'contacts',
      definition: { source: 'broadcast', audience: input.audience, label: input.audienceLabel },
      isDynamic: false,
      memberCount: members.length,
      lastComputedAt: new Date(),
    })
    .returning({ id: segments.id });
  const [b] = await tx
    .insert(broadcasts)
    .values({
      organisationId: actor.orgId,
      createdBy: actor.userId,
      name: input.name,
      channel: input.channel,
      templateId: input.template.id,
      segmentId: seg!.id,
      status: input.scheduledAt ? 'scheduled' : 'draft',
      scheduledAt: input.scheduledAt,
      throttlePerMinute: input.throttlePerMinute,
      stats: { total: members.length },
    })
    .returning();
  const checks = await checkAll(tx, input.channel, purposeOf(input.template), members);
  let optedOut = 0;
  for (let i = 0; i < members.length; i += 500) {
    const chunk = members.slice(i, i + 500);
    await tx.insert(segmentMembers).values(chunk.map((m) => ({ organisationId: actor.orgId, segmentId: seg!.id, contactId: m.contactId, leadId: m.leadId })));
    await tx.insert(broadcastRecipients).values(
      chunk.map((m) => {
        const c = checks.get(m.contactId);
        const skip = c && !c.ok ? c.reason : null;
        if (skip) optedOut += 1;
        return { organisationId: actor.orgId, broadcastId: b!.id, contactId: m.contactId, leadId: m.leadId, status: skip ? ('failed' as const) : ('queued' as const), skippedReason: skip };
      }),
    );
  }
  await tx.update(broadcasts).set({ stats: { total: members.length, optedOut } }).where(eq(broadcasts.id, b!.id));
  return { ...b!, total: members.length, skipped: optedOut };
}

export type ProcessOutcome = { done: true } | { done: false; resumeAt: Date };

/**
 * Send the next batch (throttlePerMinute recipients). Returns when to resume if more remain.
 * Every recipient is re-checked, so an opt-out received after the broadcast was built still wins.
 */
export async function processBroadcastBatch(tx: Tx, broadcastId: string): Promise<ProcessOutcome & { userId: string | null; name: string; sent: number; skipped: number }> {
  const [b] = await tx.select().from(broadcasts).where(eq(broadcasts.id, broadcastId)).limit(1);
  if (!b || b.status === 'cancelled' || b.status === 'completed') return { done: true, userId: b?.createdBy ?? null, name: b?.name ?? '', sent: 0, skipped: 0 };
  const [tpl] = b.templateId ? await tx.select().from(messageTemplates).where(eq(messageTemplates.id, b.templateId)).limit(1) : [];
  const fail = async (why: string) => {
    await tx.update(broadcasts).set({ status: 'failed', completedAt: new Date(), stats: { ...b.stats, failed: b.stats.total ?? 0 } }).where(eq(broadcasts.id, b.id));
    console.warn(`[broadcast ${b.id}] ${why}`);
    return { done: true as const, userId: b.createdBy, name: b.name, sent: 0, skipped: 0 };
  };
  if (!tpl || tpl.approval !== 'approved') return fail('template missing or not approved');
  const channel = b.channel as 'whatsapp' | 'sms';
  const purpose = purposeOf(tpl);
  if (channel === 'sms') {
    const bad = validateSmsSend({ senderId: tpl.senderId, dltTemplateId: tpl.dltTemplateId, kind: purpose === 'marketing' ? 'promotional' : 'service_explicit' });
    if (bad) return fail(bad);
    if (purpose === 'marketing' && !inPromotionalWindow()) {
      // TRAI: promotional SMS only 09:00 to 21:00 IST. Resume at the next 09:00.
      const now = new Date();
      const ist = new Date(now.getTime() + 5.5 * 3600_000);
      const next = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + (ist.getUTCHours() >= 21 ? 1 : 0), 9, 0) - 5.5 * 3600_000);
      return { done: false, resumeAt: next, userId: b.createdBy, name: b.name, sent: 0, skipped: 0 };
    }
  }
  if (b.status !== 'sending') await tx.update(broadcasts).set({ status: 'sending', startedAt: b.startedAt ?? new Date() }).where(eq(broadcasts.id, b.id));

  const batch = await tx
    .select({ id: broadcastRecipients.id, contactId: broadcastRecipients.contactId, leadId: broadcastRecipients.leadId })
    .from(broadcastRecipients)
    .where(and(eq(broadcastRecipients.broadcastId, b.id), eq(broadcastRecipients.status, 'queued'), isNull(broadcastRecipients.messageId), isNull(broadcastRecipients.deletedAt)))
    .orderBy(asc(broadcastRecipients.createdAt), asc(broadcastRecipients.id))
    .limit(b.throttlePerMinute);
  const base = await senderContext(tx, b.organisationId, b.createdBy);
  const facts = await loadFacts(tx, channel, batch.map((r) => r.contactId));
  let sent = 0;
  let skipped = 0;
  for (const r of batch) {
    const f = facts.get(r.contactId);
    const e = eligibilityOf(channel, purpose, f);
    if (!e.ok) {
      skipped += 1;
      await tx.update(broadcastRecipients).set({ status: 'failed', skippedReason: e.reason }).where(eq(broadcastRecipients.id, r.id));
      continue;
    }
    const ctx: MergeContext = { ...base, 'contact.firstName': f!.firstName ?? firstNameOf(f!.fullName), 'contact.fullName': f!.fullName };
    const body = renderTemplate(tpl.body, ctx, tpl.variables) + (tpl.footer ? `\n\n${tpl.footer}` : '');
    const res = await sendOutbound(tx, {
      orgId: b.organisationId,
      actorUserId: b.createdBy,
      channel,
      contactId: r.contactId,
      leadId: r.leadId,
      address: f!.address!,
      body,
      templateId: tpl.id,
      templateName: tpl.name,
      templateParams: templateParams(tpl.body, ctx, tpl.variables),
      broadcastId: b.id,
      sms: channel === 'sms' ? { senderId: tpl.senderId!, dltTemplateId: tpl.dltTemplateId!, kind: purpose === 'marketing' ? 'promotional' : 'service_explicit' } : undefined,
    });
    await tx
      .update(broadcastRecipients)
      .set({ messageId: res.messageId, status: res.status, skippedReason: res.status === 'failed' ? (res.error ?? 'provider error').slice(0, 200) : null })
      .where(eq(broadcastRecipients.id, r.id));
    if (res.status !== 'failed') sent += 1;
  }

  const [{ remaining }] = (await tx.execute<{ remaining: number }>(sql`
    select count(*)::int as remaining from broadcast_recipients
    where broadcast_id = ${b.id} and status = 'queued' and message_id is null and deleted_at is null`)) as unknown as [{ remaining: number }];
  const stats = await broadcastStats(tx, b.id);
  if (remaining > 0) {
    await tx.update(broadcasts).set({ stats }).where(eq(broadcasts.id, b.id));
    return { done: false, resumeAt: new Date(Date.now() + 60_000), userId: b.createdBy, name: b.name, sent, skipped };
  }
  await tx.update(broadcasts).set({ status: 'completed', completedAt: new Date(), stats }).where(eq(broadcasts.id, b.id));
  return { done: true, userId: b.createdBy, name: b.name, sent, skipped };
}

export interface BroadcastStats {
  total: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  optedOut: number;
  queued: number;
  replied: number;
}

/** Live counts: delivery and read receipts update messages, so read them from there. */
export async function broadcastStats(tx: Tx, broadcastId: string): Promise<BroadcastStats> {
  const [r] = await tx.execute<{ [K in keyof BroadcastStats]: number }>(sql`
    select
      count(*)::int as total,
      count(*) filter (where m.status in ('sent','delivered','read'))::int as sent,
      count(*) filter (where m.status in ('delivered','read'))::int as delivered,
      count(*) filter (where m.status = 'read')::int as read,
      count(*) filter (where r.message_id is not null and m.status = 'failed')::int as failed,
      count(*) filter (where r.message_id is null and r.skipped_reason is not null)::int as "optedOut",
      count(*) filter (where r.status = 'queued' and r.message_id is null)::int as queued,
      count(*) filter (where exists (
        select 1 from messages i where i.conversation_id = m.conversation_id and i.direction = 'inbound' and i.created_at > m.created_at
      ))::int as replied
    from broadcast_recipients r left join messages m on m.id = r.message_id
    where r.broadcast_id = ${broadcastId} and r.deleted_at is null`);
  return { total: 0, sent: 0, delivered: 0, read: 0, failed: 0, optedOut: 0, queued: 0, replied: 0, ...(r ?? {}) };
}

export interface BroadcastListRow {
  id: string;
  name: string;
  channel: string;
  status: string;
  templateName: string | null;
  scheduledAt: string | null;
  completedAt: string | null;
  createdAt: string;
  stats: BroadcastStats;
}

export async function listBroadcasts(tx: Tx): Promise<BroadcastListRow[]> {
  const rows = await tx
    .select({ b: broadcasts, templateName: messageTemplates.name })
    .from(broadcasts)
    .leftJoin(messageTemplates, eq(messageTemplates.id, broadcasts.templateId))
    .where(and(isNull(broadcasts.deletedAt), sql`${broadcasts.channel} <> 'email'`))
    .orderBy(sql`${broadcasts.createdAt} desc`)
    .limit(100);
  const out: BroadcastListRow[] = [];
  for (const { b, templateName } of rows) {
    out.push({
      id: b.id,
      name: b.name,
      channel: b.channel,
      status: b.status,
      templateName,
      scheduledAt: b.scheduledAt?.toISOString() ?? null,
      completedAt: b.completedAt?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
      stats: b.status === 'sending' || b.status === 'completed' ? await broadcastStats(tx, b.id) : { total: b.stats.total ?? 0, sent: 0, delivered: 0, read: 0, failed: 0, optedOut: b.stats.optedOut ?? 0, queued: (b.stats.total ?? 0) - (b.stats.optedOut ?? 0), replied: 0 },
    });
  }
  return out;
}

export interface RecipientRow {
  id: string;
  contactName: string;
  leadCode: string | null;
  status: string;
  skippedReason: string | null;
  skippedLabel: string | null;
  sentAt: string | null;
}

export async function broadcastRecipientsPage(tx: Tx, broadcastId: string, limit = 200): Promise<RecipientRow[]> {
  const rows = await tx.execute<{ id: string; name: string; code: string | null; rstatus: string; mstatus: string | null; reason: string | null; sent_at: Date | null }>(sql`
    select r.id, c.full_name as name, l.code, r.status::text as rstatus, m.status::text as mstatus, r.skipped_reason as reason, m.sent_at
    from broadcast_recipients r
    join contacts c on c.id = r.contact_id
    left join leads l on l.id = r.lead_id
    left join messages m on m.id = r.message_id
    where r.broadcast_id = ${broadcastId} and r.deleted_at is null
    order by (r.skipped_reason is null) asc, c.full_name asc
    limit ${limit}`);
  return rows.map((r) => ({
    id: r.id,
    contactName: r.name,
    leadCode: r.code,
    status: r.reason && !r.mstatus ? 'skipped' : (r.mstatus ?? r.rstatus),
    skippedReason: r.reason,
    skippedLabel: r.reason ? (SKIP_LABEL[r.reason as SkipReason] ?? r.reason) : null,
    sentAt: r.sent_at ? new Date(r.sent_at).toISOString() : null,
  }));
}

export async function cancelBroadcast(tx: Tx, id: string) {
  const [b] = await tx
    .update(broadcasts)
    .set({ status: 'cancelled', completedAt: new Date() })
    .where(and(eq(broadcasts.id, id), inArray(broadcasts.status, ['draft', 'scheduled', 'sending'])))
    .returning({ id: broadcasts.id });
  return b ?? null;
}
