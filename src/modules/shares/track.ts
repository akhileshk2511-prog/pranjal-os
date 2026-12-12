// Public side of shares: resolve a share code to its listing, and record opens and photo views.
// The code is the only credential, so lookups go by code alone and return only what the page shows.
import 'server-only';
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { ownerDb, withOrg } from '@/db/client';
import { contacts, leads, listingMedia, listings, media, microMarkets, organisations, trackedLinkEvents, trackedLinks, users } from '@/db/schema';
import { publish, topics } from '@/lib/realtime/server';
import { publicImageSrc } from '@/modules/site/listing-queries';
import { recordActivity, publishActivity } from '@/modules/timeline/write';
import type { TimelineItem } from '@/modules/timeline/types';
import { priceLabel, shareSummary } from './format';
import { SHARE_OPENED_EVENT, type ShareOpenedPayload } from './types';

export const CODE_RE = /^[0-9A-Za-z]{10}$/;

/** A repeat open inside this window does not add another timeline entry or ping the agent again. */
const REOPEN_QUIET_MS = 30 * 60_000;

export interface SharedListingView {
  code: string;
  orgName: string;
  agentName: string | null;
  agentPhone: string | null;
  recipientFirstName: string | null;
  listing: {
    code: string;
    title: string;
    summary: string;
    price: string | null;
    description: string | null;
    highlights: string[];
    bhk: number | null;
    carpetSqft: number | null;
    furnishing: string | null;
    floorNumber: number | null;
    locality: string;
    status: string;
    isPublished: boolean;
    availableFrom: string | null;
  };
  photos: { src: string; alt: string; width: number; height: number; blur: string | null }[];
}

async function linkByCode(code: string) {
  if (!CODE_RE.test(code)) return null;
  const [l] = await ownerDb()
    .select({ id: trackedLinks.id, orgId: trackedLinks.organisationId, listingId: trackedLinks.listingId, leadId: trackedLinks.leadId, contactId: trackedLinks.contactId, sharedBy: trackedLinks.sharedBy })
    .from(trackedLinks)
    .where(and(eq(trackedLinks.code, code), isNull(trackedLinks.deletedAt)))
    .limit(1);
  return l ?? null;
}

export async function getSharedListing(code: string): Promise<SharedListingView | null> {
  const link = await linkByCode(code);
  if (!link?.listingId) return null;
  return withOrg({ orgId: link.orgId }, async (tx) => {
    const [r] = await tx
      .select({ l: listings, locality: microMarkets.name })
      .from(listings)
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(and(eq(listings.id, link.listingId!), isNull(listings.deletedAt)))
      .limit(1);
    if (!r) return null;
    const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, link.orgId)).limit(1);
    const [agent] = link.sharedBy ? await tx.select({ name: users.fullName, phone: users.phone }).from(users).where(eq(users.id, link.sharedBy)).limit(1) : [];
    const [contact] = link.contactId ? await tx.select({ first: contacts.firstName, full: contacts.fullName }).from(contacts).where(eq(contacts.id, link.contactId)).limit(1) : [];
    const photos = await tx
      .select({ alt: listingMedia.alt, bucket: media.bucket, key: media.storageKey, variants: media.variants, blur: media.blurDataUrl, width: media.width, height: media.height })
      .from(listingMedia)
      .innerJoin(media, eq(media.id, listingMedia.mediaId))
      .where(and(eq(listingMedia.listingId, r.l.id), isNull(listingMedia.deletedAt), eq(listingMedia.isPublic, true), eq(listingMedia.role, 'photo')))
      .orderBy(desc(listingMedia.isCover), asc(listingMedia.position))
      .limit(24);
    const l = r.l;
    return {
      code,
      orgName: org?.name ?? 'Pranjal Properties',
      agentName: agent?.name ?? null,
      agentPhone: agent?.phone ?? null,
      recipientFirstName: contact?.first ?? contact?.full?.split(/\s+/)[0] ?? null,
      listing: {
        code: l.code,
        title: l.title,
        summary: shareSummary({ title: l.title, bhk: l.bhk, locality: r.locality, pricePaise: l.pricePaise, rentPaise: l.rentPaiseMonthly }),
        price: l.displayPriceRule === 'on_request' ? 'Price on request' : priceLabel({ pricePaise: l.pricePaise, rentPaise: l.rentPaiseMonthly }),
        description: l.description,
        highlights: l.highlights,
        bhk: l.bhk,
        carpetSqft: l.carpetSqft,
        furnishing: l.furnishing,
        floorNumber: l.floorNumber,
        locality: r.locality,
        status: l.status,
        isPublished: l.isPublished,
        availableFrom: l.availableFrom,
      },
      photos: photos.map((p, i) => ({
        src: publicImageSrc(p.bucket, p.key, p.variants as Parameters<typeof publicImageSrc>[2], 1200),
        alt: p.alt ?? `${l.title}, photo ${i + 1}`,
        width: p.width ?? 1600,
        height: p.height ?? 1067,
        blur: p.blur,
      })),
    };
  });
}

export interface TrackMeta {
  photoIndex?: number;
  secondsViewed?: number;
}

/**
 * Record one event for a share code. Opens bump the counters; the first open (and any open after a quiet
 * half hour) adds a timeline entry on the lead and a live toast for the agent who shared.
 */
export async function recordLinkEvent(
  code: string,
  event: 'open' | 'photo_view' | 'video_play' | 'brochure_download' | 'cta_click' | 'map_open',
  meta: TrackMeta,
  req: { ip: string | null; userAgent: string | null },
): Promise<{ ok: boolean }> {
  const link = await linkByCode(code);
  if (!link) return { ok: false };
  const ipHash = req.ip ? createHash('sha256').update(`${req.ip}|${link.id}`).digest('hex').slice(0, 32) : null;

  const notify = await withOrg({ orgId: link.orgId }, async (tx) => {
    await tx.insert(trackedLinkEvents).values({
      organisationId: link.orgId,
      linkId: link.id,
      event,
      meta: event === 'photo_view' || meta.secondsViewed != null ? meta : null,
      ipHash,
      userAgent: req.userAgent?.slice(0, 300) ?? null,
    });
    if (event !== 'open') return null;
    const now = new Date();
    const [before] = await tx.select({ last: trackedLinks.lastOpenedAt }).from(trackedLinks).where(eq(trackedLinks.id, link.id)).limit(1);
    const [after] = await tx
      .update(trackedLinks)
      .set({ openCount: sql`${trackedLinks.openCount} + 1`, firstOpenedAt: sql`coalesce(${trackedLinks.firstOpenedAt}, now())`, lastOpenedAt: now })
      .where(eq(trackedLinks.id, link.id))
      .returning({ openCount: trackedLinks.openCount });
    const quiet = !before?.last || now.getTime() - before.last.getTime() > REOPEN_QUIET_MS;
    if (!quiet) return null;

    const [info] = await tx
      .select({ title: listings.title, listingCode: listings.code, bhk: listings.bhk, price: listings.pricePaise, rent: listings.rentPaiseMonthly, locality: microMarkets.name })
      .from(listings)
      .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
      .where(eq(listings.id, link.listingId!))
      .limit(1);
    const [who] = link.contactId ? await tx.select({ name: contacts.fullName, first: contacts.firstName }).from(contacts).where(eq(contacts.id, link.contactId)).limit(1) : [];
    const [lead] = link.leadId ? await tx.select({ code: leads.code }).from(leads).where(eq(leads.id, link.leadId)).limit(1) : [];
    const title = info ? shareSummary({ title: info.title, bhk: info.bhk, locality: info.locality, pricePaise: info.price, rentPaise: info.rent }) : 'a shared listing';
    const contactName = who?.name ?? 'Someone';
    let activity: TimelineItem | null = null;
    if (link.leadId || link.contactId) {
      activity = await recordActivity(tx, {
        orgId: link.orgId,
        type: 'listing_opened',
        subjectType: link.leadId ? 'lead' : 'contact',
        subjectId: (link.leadId ?? link.contactId)!,
        leadId: link.leadId,
        contactId: link.contactId,
        listingId: link.listingId,
        title: `${who?.first ?? contactName.split(/\s+/)[0]} opened ${title}`,
        meta: { code, openCount: after?.openCount ?? 1 },
        refTable: 'tracked_links',
        refId: link.id,
      });
    }
    const payload: ShareOpenedPayload = {
      leadId: link.leadId,
      leadCode: lead?.code ?? null,
      contactName,
      listingTitle: title,
      listingCode: info?.listingCode ?? '',
      openCount: after?.openCount ?? 1,
    };
    return { activity, payload };
  });

  if (notify) {
    if (notify.activity) await publishActivity(link.orgId, notify.activity);
    if (link.sharedBy) {
      await publish(topics.user(link.sharedBy), SHARE_OPENED_EVENT, notify.payload);
      await publish(topics.user(link.sharedBy), 'toast', {
        title: `${notify.payload.contactName} opened your share`,
        description: `${notify.payload.listingTitle}${notify.payload.leadCode ? `, ${notify.payload.leadCode}` : ''}`,
        tone: 'info',
      });
    }
  }
  return { ok: true };
}

/** Email open pixel and click redirect. Counts only; the first click adds a timeline entry. */
export async function recordEmailEvent(code: string, event: 'open' | 'cta_click', req: { ip: string | null; userAgent: string | null }): Promise<void> {
  const link = await linkByCode(code);
  if (!link) return;
  const ipHash = req.ip ? createHash('sha256').update(`${req.ip}|${link.id}`).digest('hex').slice(0, 32) : null;
  const activity = await withOrg({ orgId: link.orgId }, async (tx) => {
    const [prior] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(trackedLinkEvents)
      .where(and(eq(trackedLinkEvents.linkId, link.id), eq(trackedLinkEvents.event, event)));
    await tx.insert(trackedLinkEvents).values({ organisationId: link.orgId, linkId: link.id, event, ipHash, userAgent: req.userAgent?.slice(0, 300) ?? null });
    if (event === 'open') {
      await tx
        .update(trackedLinks)
        .set({ openCount: sql`${trackedLinks.openCount} + 1`, firstOpenedAt: sql`coalesce(${trackedLinks.firstOpenedAt}, now())`, lastOpenedAt: new Date() })
        .where(eq(trackedLinks.id, link.id));
      return null;
    }
    if ((prior?.n ?? 0) > 0 || !(link.leadId || link.contactId)) return null;
    return recordActivity(tx, {
      orgId: link.orgId,
      type: 'email',
      subjectType: link.leadId ? 'lead' : 'contact',
      subjectId: (link.leadId ?? link.contactId)!,
      leadId: link.leadId,
      contactId: link.contactId,
      title: 'Clicked a link in a marketing email',
      meta: { code },
      refTable: 'tracked_links',
      refId: link.id,
    });
  });
  if (activity) await publishActivity(link.orgId, activity);
}
