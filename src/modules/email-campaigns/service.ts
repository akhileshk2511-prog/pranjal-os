// Email campaigns: design (subject, intro, listing cards, call to action) plus delivery through a broadcast
// row on the email channel, so recipients, consent checks and stats work exactly like WhatsApp broadcasts.
// Every email carries an unsubscribe link and List-Unsubscribe headers; opens use a pixel, clicks a signed redirect.
import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import {
  broadcastRecipients, broadcasts, emailCampaigns, listingMedia, listings, media, microMarkets, organisations, segmentMembers, segments, trackedLinks,
} from '@/db/schema';
import { firstNameOf, renderTemplate, type MergeContext } from '@/modules/templates/render';
import { eligibilityOf, loadFacts } from '@/modules/outbound/facts';
import { sendOutbound } from '@/modules/outbound/send';
import { signClick, unsubscribeToken } from '@/modules/outbound/signing';
import { checkAll, broadcastStats, senderContext, type BroadcastStats } from '@/modules/broadcasts/service';
import { resolveAudience } from '@/modules/broadcasts/audience';
import type { Audience } from '@/modules/broadcasts/schema';
import { publicImageSrc } from '@/modules/site/listing-queries';
import { listingPath, siteUrl } from '@/modules/site/urls';
import { newShareCode, priceLabel, shareSummary } from '@/modules/shares/format';
import { renderEmailHtml, renderEmailText, type EmailCard } from './render';
import type { EmailDesign } from './schema';

type CampaignRow = typeof emailCampaigns.$inferSelect;

export const ORG_ADDRESS = 'Andheri West, Mumbai';

export async function listingCards(tx: Tx, ids: string[], utmCampaign: string): Promise<EmailCard[]> {
  if (!ids.length) return [];
  const rows = await tx
    .select({
      id: listings.id, title: listings.title, slug: listings.slug, propertyType: listings.propertyType, bhk: listings.bhk, price: listings.pricePaise,
      rent: listings.rentPaiseMonthly, locality: microMarkets.name, localitySlug: microMarkets.slug, isPublished: listings.isPublished, code: listings.code,
    })
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .where(and(inArray(listings.id, ids), isNull(listings.deletedAt)));
  const covers = await tx
    .select({ listingId: listingMedia.listingId, bucket: media.bucket, key: media.storageKey, variants: media.variants })
    .from(listingMedia)
    .innerJoin(media, eq(media.id, listingMedia.mediaId))
    .where(and(inArray(listingMedia.listingId, ids), isNull(listingMedia.deletedAt), eq(listingMedia.role, 'photo'), eq(listingMedia.isPublic, true)))
    .orderBy(desc(listingMedia.isCover), asc(listingMedia.position));
  return ids
    .map((id) => rows.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => {
      const cover = covers.find((c) => c.listingId === r.id);
      const path = r.isPublished ? listingPath({ propertyType: r.propertyType, localitySlug: r.localitySlug, slug: r.slug }) : '/';
      const img = cover ? publicImageSrc(cover.bucket, cover.key, cover.variants as Parameters<typeof publicImageSrc>[2], 1200) : null;
      return {
        title: shareSummary({ title: r.title, bhk: r.bhk, locality: r.locality, pricePaise: null, rentPaise: null }),
        subtitle: `${r.title}, ${r.locality}`,
        price: priceLabel({ pricePaise: r.price, rentPaise: r.rent }),
        imageUrl: img ? (img.startsWith('http') ? img : siteUrl(img)) : null,
        url: `${siteUrl(path)}?utm_source=email&utm_medium=email&utm_campaign=${encodeURIComponent(utmCampaign)}`,
      };
    });
}

export function campaignSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'campaign';
}

export async function orgName(tx: Tx, orgId: string): Promise<string> {
  const [o] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, orgId)).limit(1);
  return o?.name ?? 'Pranjal Properties';
}

/** Preview HTML with sample merge data and no tracking. */
export async function previewHtml(tx: Tx, orgId: string, c: { name: string; subject: string; design: EmailDesign }, ctx: MergeContext): Promise<string> {
  const cards = await listingCards(tx, c.design.listingIds, campaignSlug(c.name));
  const r = (s: string) => renderTemplate(s, ctx, [{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }]);
  return renderEmailHtml({
    subject: r(c.subject),
    preheader: r(c.design.preheader),
    intro: r(c.design.intro),
    outro: r(c.design.outro),
    cards,
    cta: c.design.ctaLabel && c.design.ctaUrl ? { label: c.design.ctaLabel, url: c.design.ctaUrl } : null,
    orgName: await orgName(tx, orgId),
    address: ORG_ADDRESS,
    unsubscribeUrl: siteUrl('/u/preview'),
  });
}

/** Freeze the audience into a broadcast on the email channel and mark the campaign scheduled or sending. */
export async function startCampaign(tx: Tx, actor: { orgId: string; userId: string }, c: CampaignRow, scheduledAt: Date | null) {
  const design = (c.design ?? {}) as EmailDesign;
  if (!design.audience) throw new Error('No audience');
  const members = await resolveAudience(tx, design.audience as Audience);
  const [seg] = await tx
    .insert(segments)
    .values({ organisationId: actor.orgId, createdBy: actor.userId, name: `Email audience: ${c.name}`, entity: 'contacts', definition: { source: 'email_campaign', audience: design.audience, label: design.audienceLabel }, isDynamic: false, memberCount: members.length, lastComputedAt: new Date() })
    .returning({ id: segments.id });
  const checks = await checkAll(tx, 'email', 'marketing', members);
  const skipped = [...checks.values()].filter((v) => !v.ok).length;
  const [b] = await tx
    .insert(broadcasts)
    .values({ organisationId: actor.orgId, createdBy: actor.userId, name: `Email: ${c.name}`, channel: 'email', segmentId: seg!.id, status: scheduledAt ? 'scheduled' : 'sending', scheduledAt, startedAt: scheduledAt ? null : new Date(), throttlePerMinute: 200, stats: { total: members.length, optedOut: skipped } })
    .returning({ id: broadcasts.id });
  for (let i = 0; i < members.length; i += 500) {
    const chunk = members.slice(i, i + 500);
    await tx.insert(segmentMembers).values(chunk.map((m) => ({ organisationId: actor.orgId, segmentId: seg!.id, contactId: m.contactId, leadId: m.leadId })));
    await tx.insert(broadcastRecipients).values(
      chunk.map((m) => {
        const ch = checks.get(m.contactId);
        const reason = ch && !ch.ok ? ch.reason : null;
        return { organisationId: actor.orgId, broadcastId: b!.id, contactId: m.contactId, leadId: m.leadId, status: reason ? ('failed' as const) : ('queued' as const), skippedReason: reason };
      }),
    );
  }
  await tx
    .update(emailCampaigns)
    .set({ status: scheduledAt ? 'scheduled' : 'sending', scheduledAt, segmentId: seg!.id, design: { ...design, broadcastId: b!.id }, stats: { sent: 0 } })
    .where(eq(emailCampaigns.id, c.id));
  return { broadcastId: b!.id, total: members.length, skipped };
}

export async function processEmailBatch(tx: Tx, campaignId: string): Promise<{ done: boolean; resumeAt?: Date; userId: string | null; name: string; sent: number }> {
  const [c] = await tx.select().from(emailCampaigns).where(eq(emailCampaigns.id, campaignId)).limit(1);
  const design = (c?.design ?? {}) as EmailDesign;
  if (!c || !design.broadcastId || c.status === 'cancelled' || c.status === 'completed') return { done: true, userId: c?.createdBy ?? null, name: c?.name ?? '', sent: 0 };
  if (c.status !== 'sending') await tx.update(emailCampaigns).set({ status: 'sending' }).where(eq(emailCampaigns.id, c.id));
  await tx.update(broadcasts).set({ status: 'sending', startedAt: sql`coalesce(${broadcasts.startedAt}, now())` }).where(eq(broadcasts.id, design.broadcastId));

  const [b] = await tx.select({ throttle: broadcasts.throttlePerMinute }).from(broadcasts).where(eq(broadcasts.id, design.broadcastId)).limit(1);
  const batch = await tx
    .select({ id: broadcastRecipients.id, contactId: broadcastRecipients.contactId, leadId: broadcastRecipients.leadId })
    .from(broadcastRecipients)
    .where(and(eq(broadcastRecipients.broadcastId, design.broadcastId), eq(broadcastRecipients.status, 'queued'), isNull(broadcastRecipients.messageId)))
    .orderBy(asc(broadcastRecipients.createdAt), asc(broadcastRecipients.id))
    .limit(b?.throttle ?? 200);
  const base = await senderContext(tx, c.organisationId, c.createdBy);
  const org = await orgName(tx, c.organisationId);
  const slug = campaignSlug(c.name);
  const cards = await listingCards(tx, design.listingIds ?? [], slug);
  const facts = await loadFacts(tx, 'email', batch.map((r) => r.contactId));
  let sent = 0;
  for (const r of batch) {
    const f = facts.get(r.contactId);
    const e = eligibilityOf('email', 'marketing', f);
    if (!e.ok) {
      await tx.update(broadcastRecipients).set({ status: 'failed', skippedReason: e.reason }).where(eq(broadcastRecipients.id, r.id));
      continue;
    }
    const code = newShareCode(randomBytes(10));
    const [link] = await tx
      .insert(trackedLinks)
      .values({ organisationId: c.organisationId, createdBy: c.createdBy, code, targetUrl: siteUrl('/'), leadId: r.leadId, contactId: r.contactId, sharedBy: c.createdBy, channel: 'email' })
      .returning({ id: trackedLinks.id });
    const unsubToken = unsubscribeToken({ orgId: c.organisationId, contactId: r.contactId, channel: 'email' });
    const unsub = siteUrl(`/u/${unsubToken}`);
    const ctx: MergeContext = { ...base, 'contact.firstName': f!.firstName ?? firstNameOf(f!.fullName), 'contact.fullName': f!.fullName, unsubscribe: unsub };
    const rr = (s: string) => renderTemplate(s, ctx, [{ key: 'first_name', field: 'contact.firstName', fallback: 'there' }]);
    const input = {
      subject: rr(c.subject),
      preheader: rr(design.preheader ?? ''),
      intro: rr(design.intro ?? ''),
      outro: rr(design.outro ?? ''),
      cards,
      cta: design.ctaLabel && design.ctaUrl ? { label: design.ctaLabel, url: design.ctaUrl } : null,
      orgName: org,
      address: ORG_ADDRESS,
      unsubscribeUrl: unsub,
      pixelUrl: siteUrl(`/api/track/email/${code}`),
      wrap: (u: string) => siteUrl(`/api/track/email/${code}?u=${encodeURIComponent(u)}&s=${signClick(code, u)}`),
    };
    const res = await sendOutbound(tx, {
      orgId: c.organisationId,
      actorUserId: c.createdBy,
      channel: 'email',
      contactId: r.contactId,
      leadId: r.leadId,
      address: f!.address!,
      subject: input.subject,
      body: renderEmailText({ ...input, wrap: undefined }),
      html: renderEmailHtml(input),
      fromName: c.fromName,
      headers: { 'List-Unsubscribe': `<${siteUrl(`/api/unsubscribe/${unsubToken}`)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      broadcastId: design.broadcastId,
      trackedLinkId: link!.id,
    });
    await tx.update(trackedLinks).set({ messageId: res.messageId }).where(eq(trackedLinks.id, link!.id));
    await tx
      .update(broadcastRecipients)
      .set({ messageId: res.messageId, status: res.status, skippedReason: res.status === 'failed' ? (res.error ?? 'provider error').slice(0, 200) : null })
      .where(eq(broadcastRecipients.id, r.id));
    if (res.status !== 'failed') sent += 1;
  }
  const stats = await emailStats(tx, c.id, design.broadcastId);
  const remaining = stats.queued;
  if (remaining > 0) {
    await tx.update(emailCampaigns).set({ stats: { sent: stats.sent, opened: stats.opened, clicked: stats.clicked, bounced: stats.failed, unsubscribed: stats.unsubscribed } }).where(eq(emailCampaigns.id, c.id));
    return { done: false, resumeAt: new Date(Date.now() + 60_000), userId: c.createdBy, name: c.name, sent };
  }
  await tx.update(broadcasts).set({ status: 'completed', completedAt: new Date() }).where(eq(broadcasts.id, design.broadcastId));
  await tx
    .update(emailCampaigns)
    .set({ status: 'completed', stats: { sent: stats.sent, opened: stats.opened, clicked: stats.clicked, bounced: stats.failed, unsubscribed: stats.unsubscribed } })
    .where(eq(emailCampaigns.id, c.id));
  return { done: true, userId: c.createdBy, name: c.name, sent };
}

export interface EmailStats extends BroadcastStats {
  opened: number;
  clicked: number;
  unsubscribed: number;
}

export async function emailStats(tx: Tx, campaignId: string, broadcastId: string | undefined): Promise<EmailStats> {
  const zero: EmailStats = { total: 0, sent: 0, delivered: 0, read: 0, failed: 0, optedOut: 0, queued: 0, replied: 0, opened: 0, clicked: 0, unsubscribed: 0 };
  if (!broadcastId) return zero;
  const b = await broadcastStats(tx, broadcastId);
  const [r] = await tx.execute<{ opened: number; clicked: number; unsubscribed: number }>(sql`
    select
      count(distinct l.id) filter (where l.open_count > 0)::int as opened,
      count(distinct l.id) filter (where exists (select 1 from tracked_link_events e where e.link_id = l.id and e.event = 'cta_click'))::int as clicked,
      (select count(*)::int from contact_consents cc
        join broadcast_recipients br on br.contact_id = cc.contact_id and br.broadcast_id = ${broadcastId}
        where cc.purpose = 'email' and cc.status = 'withdrawn' and cc.source = 'unsubscribe_link' and cc.captured_at >= (select created_at from email_campaigns where id = ${campaignId})) as unsubscribed
    from tracked_links l join messages m on m.id = l.message_id
    where m.broadcast_id = ${broadcastId}`);
  return { ...zero, ...b, ...(r ?? {}) };
}
