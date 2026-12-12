// Tracked listing shares. One short link per (recipient, listing); opens and photo views flow back
// to the lead timeline and ping the agent who shared.
//
//   import { shareListings } from '@/modules/shares/service';
//   const res = await shareListings(tx, actor, { leadId, listingIds, channel: 'whatsapp' });
//   if (res.ok) after(() => publishShare(orgId, res));   // broadcast the timeline item after commit
//
// Server actions should use `shareListingsAction` from './actions', which wraps this with RBAC and audit.
import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { conversations, leads, listings, matches, microMarkets, organisations, trackedLinks, users } from '@/db/schema';
import { recordActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { isWindowOpen } from '@/integrations/whatsapp/window';
import { loadFacts, eligibilityOf } from '@/modules/outbound/facts';
import { SKIP_LABEL } from '@/modules/outbound/eligibility';
import { sendOutbound } from '@/modules/outbound/send';
import { renderTemplate, templateParams, textToHtml } from '@/modules/templates/render';
import { templateByName } from '@/modules/templates/queries';
import { composeShareText, linksBlock, linksInline, newShareCode, shareSummary, siteBase, type ShareLine } from './format';
import type { ShareLink, ShareListingsInput, ShareResult } from './types';

export type { ShareListingsInput, ShareResult, ShareLink } from './types';

export interface ShareActor {
  orgId: string;
  userId: string;
}

export const SHARE_TEMPLATE = { whatsapp: 'listing_share', sms: 'listing_share_sms', email: 'listing_share_email' } as const;

export interface ShareOutcome {
  result: ShareResult;
  /** Timeline item to publish after commit (publishActivity). */
  activity: TimelineItem | null;
}

export async function shareListings(tx: Tx, actor: ShareActor, input: ShareListingsInput): Promise<ShareOutcome> {
  const listingIds = [...new Set(input.listingIds)].slice(0, 10);
  if (!listingIds.length) return { result: { ok: false, reason: 'not_found', message: 'Pick at least one listing' }, activity: null };

  // ---- recipient
  let leadId = input.leadId ?? null;
  let contactId = input.contactId ?? null;
  let leadCode: string | null = null;
  if (leadId) {
    const [l] = await tx.select({ contactId: leads.contactId, code: leads.code }).from(leads).where(and(eq(leads.id, leadId), isNull(leads.deletedAt))).limit(1);
    if (!l) return { result: { ok: false, reason: 'not_found', message: 'Lead not found' }, activity: null };
    contactId = l.contactId;
    leadCode = l.code;
  } else if (contactId) {
    const [l] = await tx
      .select({ id: leads.id, code: leads.code })
      .from(leads)
      .where(and(eq(leads.contactId, contactId), isNull(leads.deletedAt), inArray(leads.status, ['new', 'open'])))
      .orderBy(desc(leads.createdAt))
      .limit(1);
    leadId = l?.id ?? null;
    leadCode = l?.code ?? null;
  }
  if (!contactId) return { result: { ok: false, reason: 'not_found', message: 'Pick a lead or contact' }, activity: null };

  const facts = (await loadFacts(tx, input.channel, [contactId])).get(contactId);
  const ok = eligibilityOf(input.channel, 'service', facts);
  if (!ok.ok) return { result: { ok: false, reason: ok.reason, message: SKIP_LABEL[ok.reason] }, activity: null };

  // ---- listings
  const rows = await tx
    .select({ id: listings.id, code: listings.code, title: listings.title, bhk: listings.bhk, pricePaise: listings.pricePaise, rentPaise: listings.rentPaiseMonthly, locality: microMarkets.name })
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .where(and(inArray(listings.id, listingIds), isNull(listings.deletedAt)));
  const ordered = listingIds.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  if (!ordered.length) return { result: { ok: false, reason: 'not_found', message: 'Listing not found' }, activity: null };

  const [actorRow] = await tx.select({ fullName: users.fullName, phone: users.phone }).from(users).where(eq(users.id, actor.userId)).limit(1);
  const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, actor.orgId)).limit(1);
  const agentName = actorRow?.fullName ?? 'Pranjal Properties';
  const orgName = org?.name ?? 'Pranjal Properties';

  // ---- tracked links (one per listing)
  const base = siteBase();
  const links: (ShareLink & { linkId: string; line: ShareLine })[] = [];
  for (const l of ordered) {
    const code = newShareCode(randomBytes(10));
    const url = `${base}/s/${code}`;
    const [link] = await tx
      .insert(trackedLinks)
      .values({ organisationId: actor.orgId, createdBy: actor.userId, code, targetUrl: url, listingId: l.id, leadId, contactId, sharedBy: actor.userId, channel: input.channel })
      .returning({ id: trackedLinks.id });
    links.push({ listingId: l.id, code, url, title: l.title, linkId: link!.id, line: { title: l.title, bhk: l.bhk, locality: l.locality, pricePaise: l.pricePaise, rentPaise: l.rentPaise, url } });
  }

  // ---- message
  const lines = links.map((l) => l.line);
  const ctx = {
    'contact.firstName': facts!.firstName ?? facts!.fullName.split(/\s+/)[0] ?? null,
    'contact.fullName': facts!.fullName,
    'agent.fullName': agentName,
    'agent.firstName': agentName.split(/\s+/)[0],
    'agent.phone': actorRow?.phone ?? null,
    'org.name': orgName,
    'lead.code': leadCode,
    links: linksBlock(lines),
    'listing.title': ordered[0]!.title,
    'listing.link': links[0]!.url,
  };
  const tpl = await templateByName(tx, input.channel, SHARE_TEMPLATE[input.channel]);
  const approvedTpl = tpl && tpl.approval === 'approved' ? tpl : null;
  if (input.channel === 'sms' && (!approvedTpl || !approvedTpl.dltTemplateId || !approvedTpl.senderId)) {
    return { result: { ok: false, reason: 'no_template', message: 'No approved DLT template for SMS shares yet (listing_share_sms)' }, activity: null };
  }
  const freeText = composeShareText({ firstName: ctx['contact.firstName'], agentName, orgName, lines, note: input.message });
  // WhatsApp free text (a personal note) is only allowed inside the 24 hour customer service window;
  // outside it, or with no note, the approved template goes out instead.
  let windowOpen = true;
  if (input.channel === 'whatsapp') {
    const [conv] = await tx
      .select({ lastInboundAt: conversations.lastInboundAt })
      .from(conversations)
      .where(and(eq(conversations.channel, 'whatsapp'), eq(conversations.channelAddress, facts!.address!)))
      .limit(1);
    windowOpen = isWindowOpen(conv?.lastInboundAt ?? null);
    if (!windowOpen && !approvedTpl && process.env.LIVE_MODE === 'true') {
      return { result: { ok: false, reason: 'no_template', message: 'The 24 hour window is closed and listing_share is not approved yet' }, activity: null };
    }
  }
  const useTemplate = !!approvedTpl && (!input.message?.trim() || (input.channel === 'whatsapp' && !windowOpen));
  // Template parameters must be single-line (WhatsApp) and short (SMS); email keeps the readable block.
  const tctx = input.channel === 'email' ? ctx : { ...ctx, links: linksInline(lines) };
  const body = useTemplate ? renderTemplate(approvedTpl.body, tctx, approvedTpl.variables) : freeText;
  const subject =
    input.channel === 'email'
      ? approvedTpl?.subject
        ? renderTemplate(approvedTpl.subject, ctx, approvedTpl.variables)
        : ordered.length === 1
          ? shareSummary(lines[0]!)
          : `${ordered.length} homes picked for you`
      : undefined;

  const sent = await sendOutbound(tx, {
    orgId: actor.orgId,
    actorUserId: actor.userId,
    channel: input.channel,
    contactId,
    leadId,
    address: facts!.address!,
    body,
    subject,
    html: input.channel === 'email' ? textToHtml(body) : undefined,
    fromName: `${agentName}, ${orgName}`,
    templateId: useTemplate ? approvedTpl.id : null,
    templateName: useTemplate ? approvedTpl.name : null,
    templateParams: useTemplate ? templateParams(approvedTpl.body, tctx, approvedTpl.variables) : undefined,
    trackedLinkId: links.length === 1 ? links[0]!.linkId : null,
    sms: input.channel === 'sms' ? { senderId: approvedTpl!.senderId!, dltTemplateId: approvedTpl!.dltTemplateId!, kind: 'service_implicit' } : undefined,
  });
  await tx
    .update(trackedLinks)
    .set({ messageId: sent.messageId })
    .where(inArray(trackedLinks.id, links.map((l) => l.linkId)));

  // ---- side effects: match status, listing counters, timeline
  if (leadId) {
    await tx
      .update(matches)
      .set({ status: 'shared', sharedAt: new Date(), sharedBy: actor.userId })
      .where(and(eq(matches.leadId, leadId), inArray(matches.listingId, ordered.map((l) => l.id)), inArray(matches.status, ['new', 'shared'])));
  }
  await tx.update(listings).set({ shareCount: sql`${listings.shareCount} + 1` }).where(inArray(listings.id, ordered.map((l) => l.id)));

  const channelLabel = input.channel === 'whatsapp' ? 'WhatsApp' : input.channel === 'sms' ? 'SMS' : 'email';
  const activity = await recordActivity(tx, {
    orgId: actor.orgId,
    type: 'listing_shared',
    subjectType: leadId ? 'lead' : 'contact',
    subjectId: leadId ?? contactId,
    leadId,
    contactId,
    listingId: ordered.length === 1 ? ordered[0]!.id : null,
    actorUserId: actor.userId,
    title: `Shared ${ordered.length === 1 ? shareSummary(lines[0]!) : `${ordered.length} listings`} on ${channelLabel}`,
    body: sent.status === 'failed' ? `Not delivered: ${sent.error ?? 'provider error'}` : null,
    meta: { channel: input.channel, messageId: sent.messageId, listings: links.map((l) => ({ id: l.listingId, code: l.code, title: l.title })), status: sent.status },
    refTable: 'messages',
    refId: sent.messageId,
  });

  return {
    result: {
      ok: true,
      messageId: sent.messageId,
      status: sent.status,
      links: links.map(({ listingId, code, url, title }) => ({ listingId, code, url, title })),
      leadId,
      contactId,
      ...(sent.error ? { error: sent.error } : {}),
    },
    activity,
  };
}

/** Share stats for a lead: which links were opened and how many photos were viewed. */
export async function shareStatsForLead(tx: Tx, leadId: string) {
  return tx
    .select({
      code: trackedLinks.code,
      listingId: trackedLinks.listingId,
      channel: trackedLinks.channel,
      openCount: trackedLinks.openCount,
      firstOpenedAt: trackedLinks.firstOpenedAt,
      lastOpenedAt: trackedLinks.lastOpenedAt,
      createdAt: trackedLinks.createdAt,
      title: listings.title,
      photoViews: sql<number>`(select count(*)::int from tracked_link_events e where e.link_id = ${trackedLinks.id} and e.event = 'photo_view')`,
    })
    .from(trackedLinks)
    .leftJoin(listings, eq(listings.id, trackedLinks.listingId))
    .where(eq(trackedLinks.leadId, leadId))
    .orderBy(desc(trackedLinks.createdAt))
    .limit(50);
}

