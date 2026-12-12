'use server';
import { after } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { broadcasts, emailCampaigns, users } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { emailAdapter } from '@/integrations/email';
import { describeAudience } from '@/modules/broadcasts/audience';
import { senderContext } from '@/modules/broadcasts/service';
import { renderTemplate } from '@/modules/templates/render';
import { checkFairHousing } from '@/lib/fair-housing';
import { emailCampaignIdInput, saveEmailCampaignInput, sendEmailCampaignInput, type EmailDesign } from './schema';
import { enqueueEmailCampaign } from './jobs';
import { previewHtml, startCampaign } from './service';

export const saveEmailCampaign = action(
  { module: 'broadcasts', perm: 'create', input: saveEmailCampaignInput, audit: { action: 'update', entityType: 'email_campaigns' }, tags: ['email-campaigns'] },
  async ({ tx, session, input, setAudit }) => {
    const text = [input.subject, input.design.preheader, input.design.intro, input.design.outro].join('\n');
    if (text.includes('\u2014')) throw new ActionError('Replace the em dash with a comma or full stop');
    const fh = checkFairHousing(text);
    if (fh.length) throw new ActionError(`Fair housing: ${fh[0]!.message}`);
    const design: EmailDesign = { ...input.design, audience: input.audience, audienceLabel: describeAudience(input.audience) };
    if (input.id) {
      const [row] = await tx
        .update(emailCampaigns)
        .set({ name: input.name, subject: input.subject, fromName: input.fromName, design, updatedBy: session.userId })
        .where(and(eq(emailCampaigns.id, input.id), inArray(emailCampaigns.status, ['draft', 'scheduled'])))
        .returning({ id: emailCampaigns.id });
      if (!row) throw new ActionError('Only drafts can be edited');
      setAudit({ summary: `Edited email ${input.name}` });
      return row;
    }
    const [row] = await tx
      .insert(emailCampaigns)
      .values({ organisationId: session.orgId, createdBy: session.userId, name: input.name, subject: input.subject, fromName: input.fromName, design })
      .returning({ id: emailCampaigns.id });
    setAudit({ summary: `Created email ${input.name}` });
    return row!;
  },
);

export const emailPreview = action({ module: 'broadcasts', perm: 'view', input: saveEmailCampaignInput }, async ({ tx, session, input }) => {
  const ctx = { ...(await senderContext(tx, session.orgId, session.userId)), 'contact.firstName': 'Rohan', 'contact.fullName': 'Rohan Mehta' };
  return { html: await previewHtml(tx, session.orgId, { name: input.name, subject: input.subject, design: { ...input.design } }, ctx) };
});

/** Sends one copy to the signed-in user (dev mailbox unless live). */
export const sendTestEmail = action({ module: 'broadcasts', perm: 'create', input: emailCampaignIdInput, audit: { action: 'send', entityType: 'email_campaigns' } }, async ({ tx, session, input }) => {
  const [c] = await tx.select().from(emailCampaigns).where(eq(emailCampaigns.id, input.id)).limit(1);
  if (!c) throw new ActionError('Campaign not found');
  const [u] = await tx.select({ email: users.email, name: users.fullName }).from(users).where(eq(users.id, session.userId)).limit(1);
  const ctx = { ...(await senderContext(tx, session.orgId, session.userId)), 'contact.firstName': u?.name.split(' ')[0] ?? 'there', 'contact.fullName': u?.name ?? '' };
  const html = await previewHtml(tx, session.orgId, { name: c.name, subject: c.subject, design: c.design as EmailDesign }, ctx);
  const res = await emailAdapter().send({ to: { email: u!.email, name: u!.name }, from: { email: process.env.EMAIL_FROM ?? 'hello@example.com', name: c.fromName }, subject: `[Test] ${renderTemplate(c.subject, ctx, [{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }])}`, html, text: 'Test email' });
  if (res.status === 'failed') throw new ActionError(res.error ?? 'Could not send');
  return { to: u!.email };
});

export const sendEmailCampaign = action(
  { module: 'broadcasts', perm: 'create', input: sendEmailCampaignInput, audit: { action: 'send', entityType: 'email_campaigns' }, tags: ['email-campaigns'] },
  async ({ tx, session, input, setAudit }) => {
    const [c] = await tx.select().from(emailCampaigns).where(and(eq(emailCampaigns.id, input.id), eq(emailCampaigns.status, 'draft'))).limit(1);
    if (!c) throw new ActionError('Only drafts can be sent');
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    const r = await startCampaign(tx, { orgId: session.orgId, userId: session.userId }, c, scheduledAt);
    if (r.total === 0) throw new ActionError('This audience is empty');
    if (r.total === r.skipped) throw new ActionError('Everyone in this audience would be skipped (no email consent, unsubscribed or no email)');
    after(() => enqueueEmailCampaign(session.orgId, c.id, scheduledAt ?? undefined));
    setAudit({ summary: `Email ${c.name}: ${r.total} recipients, ${r.skipped} skipped` });
    return r;
  },
);

export const cancelEmailCampaign = action(
  { module: 'broadcasts', perm: 'edit', input: emailCampaignIdInput, audit: { action: 'update', entityType: 'email_campaigns' }, tags: ['email-campaigns'] },
  async ({ tx, input }) => {
    const [c] = await tx
      .update(emailCampaigns)
      .set({ status: 'cancelled' })
      .where(and(eq(emailCampaigns.id, input.id), inArray(emailCampaigns.status, ['draft', 'scheduled', 'sending'])))
      .returning();
    if (!c) throw new ActionError('This email can no longer be cancelled');
    const bid = (c.design as EmailDesign | null)?.broadcastId;
    if (bid) await tx.update(broadcasts).set({ status: 'cancelled', completedAt: new Date() }).where(eq(broadcasts.id, bid));
    return { id: c.id };
  },
);
