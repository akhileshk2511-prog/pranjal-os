'use server';
import { after } from 'next/server';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { broadcasts, messageTemplates, segments, tags } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { describeAudience } from './audience';
import { enqueueBroadcast } from './jobs';
import { broadcastIdInput, createBroadcastInput, previewAudienceInput, type Audience } from './schema';
import { cancelBroadcast, createBroadcast, previewAudience, senderContext } from './service';

async function audienceLabel(tx: Tx, a: Audience) {
  if (a.kind === 'tag') {
    const rows = await tx.select({ name: tags.name }).from(tags).where(inArray(tags.id, a.tagIds));
    return describeAudience(a, { tags: rows.map((r) => r.name) });
  }
  if (a.kind === 'segment') {
    const [s] = await tx.select({ name: segments.name }).from(segments).where(eq(segments.id, a.segmentId)).limit(1);
    return describeAudience(a, { segment: s?.name });
  }
  return describeAudience(a);
}

async function approvedTemplate(tx: Tx, id: string, channel: 'whatsapp' | 'sms' | 'email') {
  const [t] = await tx
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.id, id), eq(messageTemplates.channel, channel), isNull(messageTemplates.deletedAt)))
    .limit(1);
  if (!t) throw new ActionError('Template not found for this channel');
  return t;
}

/** Count, consent check and three sample messages, before anything is created. */
export const previewBroadcastAudience = action({ module: 'broadcasts', perm: 'view', input: previewAudienceInput }, async ({ tx, session, input }) => {
  const template = input.templateId ? await approvedTemplate(tx, input.templateId, input.channel) : null;
  const ctx = await senderContext(tx, session.orgId, session.userId);
  return { ...(await previewAudience(tx, { channel: input.channel, template, audience: input.audience, ctx })), label: await audienceLabel(tx, input.audience) };
});

export const createBroadcastAction = action(
  { module: 'broadcasts', perm: 'create', input: createBroadcastInput, audit: { action: 'create', entityType: 'broadcasts' }, tags: ['broadcasts'] },
  async ({ tx, session, input, setAudit }) => {
    const template = await approvedTemplate(tx, input.templateId, input.channel);
    if (template.approval !== 'approved') throw new ActionError('This template is not approved yet. Submit it from Templates first.');
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (scheduledAt && scheduledAt.getTime() < Date.now() - 60_000) throw new ActionError('Pick a time in the future', { scheduledAt: ['Pick a time in the future'] });
    const label = await audienceLabel(tx, input.audience);
    const b = await createBroadcast(tx, { orgId: session.orgId, userId: session.userId }, { name: input.name, channel: input.channel, template, audience: input.audience, audienceLabel: label, scheduledAt, throttlePerMinute: input.throttlePerMinute });
    if (b.total === 0) throw new ActionError('This audience is empty');
    if (b.total === b.skipped) throw new ActionError('Everyone in this audience would be skipped (consent or opt-out)');
    if (scheduledAt || input.sendNow) {
      await tx.update(broadcasts).set({ status: scheduledAt ? 'scheduled' : 'sending', startedAt: scheduledAt ? null : new Date() }).where(eq(broadcasts.id, b.id));
      after(() => enqueueBroadcast(session.orgId, b.id, scheduledAt ?? undefined));
    }
    setAudit({ summary: `Broadcast ${input.name}: ${b.total} recipients, ${b.skipped} skipped${scheduledAt ? `, scheduled ${scheduledAt.toISOString()}` : ''}` });
    return { id: b.id, total: b.total, skipped: b.skipped };
  },
);

export const sendBroadcastNow = action(
  { module: 'broadcasts', perm: 'create', input: broadcastIdInput, audit: { action: 'send', entityType: 'broadcasts' }, tags: ['broadcasts'] },
  async ({ tx, session, input }) => {
    const [b] = await tx
      .update(broadcasts)
      .set({ status: 'sending', scheduledAt: null, startedAt: new Date() })
      .where(and(eq(broadcasts.id, input.id), inArray(broadcasts.status, ['draft', 'scheduled'])))
      .returning({ id: broadcasts.id });
    if (!b) throw new ActionError('This broadcast has already been sent or cancelled');
    after(() => enqueueBroadcast(session.orgId, b.id));
    return b;
  },
);

export const cancelBroadcastAction = action(
  { module: 'broadcasts', perm: 'edit', input: broadcastIdInput, audit: { action: 'update', entityType: 'broadcasts' }, tags: ['broadcasts'] },
  async ({ tx, input, setAudit }) => {
    const b = await cancelBroadcast(tx, input.id);
    if (!b) throw new ActionError('Only drafts, scheduled or sending broadcasts can be cancelled');
    setAudit({ summary: 'Cancelled broadcast' });
    return b;
  },
);
