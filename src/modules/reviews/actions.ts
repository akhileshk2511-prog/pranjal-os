'use server';
// Ask a happy client (NPS 9 or 10) for a Google review on WhatsApp, and keep the firm's Google review link.
// Messages go through the outbound path, so the mock adapter is used unless LIVE_MODE=true with real keys.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { action, ActionError } from '@/lib/action';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { reviewRequestText, validGoogleReviewUrl } from './rules';

export const setGoogleReviewLink = action(
  {
    module: 'settings',
    perm: 'edit',
    input: z.object({ url: z.string().trim().max(300) }),
    audit: { action: 'update', entityType: 'organisations' },
    tags: ['reviews'],
  },
  async ({ tx, session, input, setAudit }) => {
    if (input.url && !validGoogleReviewUrl(input.url)) throw new ActionError('Use the review link from your Google Business Profile (https://g.page/... or a Google Maps link)', { url: ['Not a Google link'] });
    await tx.execute(sql`
      update organisations set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{reviews}',
        coalesce(settings -> 'reviews', '{}'::jsonb) || jsonb_build_object('googleReviewUrl', ${input.url || null}::text), true), updated_at = now()
      where id = ${session.orgId}`);
    setAudit({ entityId: session.orgId, summary: input.url ? 'Google review link saved' : 'Google review link removed' });
    return { url: input.url || null };
  },
);

export const requestGoogleReview = action(
  {
    module: 'campaigns',
    perm: 'create',
    input: z.object({ feedbackId: z.string().uuid() }),
    audit: { action: 'send', entityType: 'feedback_responses' },
    tags: ['reviews'],
  },
  async ({ tx, session, input, setAudit }) => {
    const [org] = (await tx.execute(sql`select settings #>> '{reviews,googleReviewUrl}' as url from organisations where id = ${session.orgId}`)) as unknown as { url: string | null }[];
    const link = org?.url;
    if (!link) throw new ActionError('Add your Google review link first');
    const [f] = (await tx.execute(sql`
      select id, contact_id as "contactId", lead_id as "leadId", score, answers ? 'reviewRequestedAt' as asked
      from feedback_responses where id = ${input.feedbackId} and kind = 'nps' and deleted_at is null and submitted_at is not null
      for update`)) as unknown as { id: string; contactId: string; leadId: string | null; score: number | null; asked: boolean }[];
    if (!f) throw new ActionError('Survey answer not found');
    if ((f.score ?? 0) < 9) throw new ActionError('Only clients who scored 9 or 10 are asked for a review');
    if (f.asked) throw new ActionError('Already asked for a review');
    const facts = (await loadFacts(tx, 'whatsapp', [f.contactId])).get(f.contactId);
    const ok = eligibilityOf('whatsapp', 'service', facts);
    if (!ok.ok) throw new ActionError(`Cannot message on WhatsApp: ${SKIP_LABEL[ok.reason]}`);
    if (!facts?.address) throw new ActionError('No WhatsApp number for this client');
    const first = facts.firstName ?? facts.fullName.split(' ')[0] ?? 'there';
    const body = reviewRequestText(first, session.orgName, link);
    const sent = await sendOutbound(tx, { orgId: session.orgId, actorUserId: session.userId, channel: 'whatsapp', contactId: f.contactId, leadId: f.leadId, address: facts.address, body });
    await tx.execute(sql`
      update feedback_responses set answers = answers || jsonb_build_object('reviewRequestedAt', now(), 'reviewRequestedBy', ${session.userId}::text), updated_at = now()
      where id = ${f.id}`);
    setAudit({ entityId: f.id, summary: 'Asked for a Google review on WhatsApp' });
    return { status: sent.status };
  },
);
