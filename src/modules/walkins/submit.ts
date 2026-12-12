// submitWalkIn(): kiosk, door QR and front desk all land here.
//   1. captureLead(source walk_in): dedupe, consent, routing (C4 engine), timeline.
//   2. One org transaction: requirement top-up for returning leads, optional front desk agent pick,
//      synchronous match compute, top 3 published listings, walk_ins visitor log row, WhatsApp thank-you.
//   3. After commit: realtime toast to the agent and a walkin.created event for the front desk log.
// Idempotent per clientId, so the kiosk offline queue can retry safely. Target: well under 5 s with mocks.
import 'server-only';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg, type Tx } from '@/db/client';
import { assignmentLog, branches, contacts, leads, listings, microMarkets, organisations, users, walkIns } from '@/db/schema';
import { writeAudit } from '@/lib/audit';
import { formatINRCompact, formatRent } from '@/lib/format';
import { publish, toastUser, topics } from '@/lib/realtime/server';
import { captureLead } from '@/modules/leads/capture';
import { isIndianMobile, phoneKey } from '@/modules/leads/capture-schema';
import { computeForRequirement, matchesForRequirement } from '@/modules/matching/queries';
import { listingPath, siteUrl } from '@/modules/site/urls';
import { publishActivity } from '@/modules/timeline/write';
import { chipsSchema, chipsToRequirement, requirementLabel } from './chips';
import { consentTextFor } from './kiosk-i18n';
import { detectRevisit, WALKIN_NOTICE_VERSION, type RevisitInfo } from './service';
import { thankYouSender, type ThankYouListing } from './thank-you';

export const walkInInputSchema = z.object({
  /** Client generated id: the offline queue retries with the same one. */
  clientId: z.uuid(),
  name: z.string().trim().min(2, 'Please enter your name').max(120),
  phone: z.string().trim().refine(isIndianMobile, 'Please enter a 10 digit mobile number'),
  email: z.union([z.literal(''), z.email('Please check the email address')]).optional(),
  chips: chipsSchema,
  consent: z.literal(true, { message: 'Please agree so we can help you' }),
  marketing: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
  /** Front desk only: pick the agent instead of the routing rules. */
  agentUserId: z.uuid().optional(),
  /** When the visitor submitted (the offline queue may send it later). */
  capturedAt: z.iso.datetime().optional(),
  /** Language the visitor read the form and consent notice in. */
  lang: z.enum(['en', 'hi', 'mr']).optional(),
});
export type WalkInInput = z.input<typeof walkInInputSchema>;
export type WalkInParsed = z.output<typeof walkInInputSchema>;

export type WalkInActor = { type: 'user'; userId: string } | { type: 'kiosk'; keyId: string } | { type: 'public' };

export interface WalkInContext {
  orgId: string;
  mode: 'kiosk' | 'front_desk' | 'qr';
  branchId: string | null;
  actor: WalkInActor;
  otpVerified?: boolean;
  ip?: string | null;
  userAgent?: string | null;
}

export interface WalkInMatch {
  code: string;
  title: string;
  priceLabel: string;
}

export interface WalkInResult {
  walkInId: string;
  leadId: string;
  leadCode: string;
  isNew: boolean;
  duplicate: boolean;
  revisit: RevisitInfo;
  label: string;
  agent: { id: string; name: string } | null;
  matches: WalkInMatch[];
  whatsappSent: boolean;
  ms: { capture: number; total: number };
}

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

async function existingByClientId(tx: Tx, clientId: string) {
  const [w] = await tx
    .select({ id: walkIns.id, leadId: walkIns.leadId, assignedUserId: walkIns.assignedUserId, whatsappSentAt: walkIns.whatsappSentAt, requirement: walkIns.requirement, matchedListingIds: walkIns.matchedListingIds })
    .from(walkIns)
    .where(sql`${walkIns.requirement}->>'clientId' = ${clientId}`)
    .limit(1);
  return w ?? null;
}

async function replayResult(orgId: string, clientId: string, t0: number): Promise<WalkInResult | null> {
  return withOrg({ orgId }, async (tx) => {
    const w = await existingByClientId(tx, clientId);
    if (!w || !w.leadId) return null;
    const [l] = await tx.select({ code: leads.code }).from(leads).where(eq(leads.id, w.leadId)).limit(1);
    const [u] = w.assignedUserId ? await tx.select({ id: users.id, name: users.fullName }).from(users).where(eq(users.id, w.assignedUserId)).limit(1) : [];
    const req = w.requirement as { label?: string; revisit?: RevisitInfo; matches?: WalkInMatch[] };
    return {
      walkInId: w.id,
      leadId: w.leadId,
      leadCode: l?.code ?? '',
      isNew: false,
      duplicate: true,
      revisit: req.revisit ?? { isRevisit: false, previousVisits: 0, lastVisitAt: null, knownContact: false },
      label: req.label ?? '',
      agent: u ?? null,
      matches: req.matches ?? [],
      whatsappSent: !!w.whatsappSentAt,
      ms: { capture: 0, total: Math.round(performance.now() - t0) },
    };
  });
}

export async function submitWalkIn(ctx: WalkInContext, raw: WalkInInput): Promise<WalkInResult> {
  const t0 = performance.now();
  const input = walkInInputSchema.parse(raw);
  const replay = await replayResult(ctx.orgId, input.clientId, t0);
  if (replay) return replay;

  const key = phoneKey(input.phone)!;
  const e164 = `+91${key}`;
  const req = chipsToRequirement(input.chips);
  const actorUserId = ctx.actor.type === 'user' ? ctx.actor.userId : null;

  // ---- before capture: who is this, which branch, area names for the label
  const pre = await withOrg({ orgId: ctx.orgId, userId: actorUserId }, async (tx) => {
    const prior = await tx
      .select({ phone: walkIns.phone, checkedInAt: walkIns.checkedInAt })
      .from(walkIns)
      .where(and(eq(walkIns.phone, e164), isNull(walkIns.deletedAt)))
      .orderBy(desc(walkIns.checkedInAt))
      .limit(50);
    const [known] = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.phoneNormalized, key), isNull(contacts.deletedAt))).limit(1);
    const areas = req.microMarketIds.length
      ? await tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(inArray(microMarkets.id, req.microMarketIds))
      : [];
    const [branch] = ctx.branchId ? await tx.select({ name: branches.name }).from(branches).where(eq(branches.id, ctx.branchId)).limit(1) : [];
    const [org] = await tx.select({ name: organisations.name }).from(organisations).where(eq(organisations.id, ctx.orgId)).limit(1);
    return { prior, known: !!known, areas, branchName: branch?.name ?? null, orgName: org?.name ?? 'our office' };
  });
  const revisit = detectRevisit(e164, pre.prior, { knownContact: pre.known });
  const areaName = new Map(pre.areas.map((a) => [a.id, a.name]));
  const label = requirementLabel(input.chips, (id) => areaName.get(id));
  const modeLabel = ctx.mode === 'kiosk' ? 'kiosk' : ctx.mode === 'qr' ? 'door QR' : 'front desk';

  // ---- 1. capture (routing, consent, timeline)
  const purposes: ('data_processing' | 'transactional' | 'marketing' | 'whatsapp')[] = ['data_processing', 'transactional'];
  if (input.marketing) purposes.push('marketing', 'whatsapp');
  const cap = await captureLead({
    orgId: ctx.orgId,
    source: 'walk_in',
    sourceDetail: [pre.branchName, modeLabel].filter(Boolean).join(', '),
    kind: 'walk_in',
    name: input.name,
    phone: e164,
    email: input.email || undefined,
    message: input.note || undefined,
    intent: req.intent,
    requirement: {
      segment: req.segment,
      propertyTypes: req.propertyTypes,
      bhkMin: req.bhkMin,
      bhkMax: req.bhkMax,
      budgetMinPaise: req.budgetMinPaise,
      budgetMaxPaise: req.budgetMaxPaise,
      rentMaxPaise: req.rentMaxPaise,
      microMarketIds: req.microMarketIds,
    },
    externalId: `walkin:${input.clientId}`,
    consentSource: `walk_in:${ctx.mode}`,
    consent: {
      purposes,
      noticeVersion: input.lang && input.lang !== 'en' ? `${WALKIN_NOTICE_VERSION}-${input.lang}` : WALKIN_NOTICE_VERSION,
      text: consentTextFor(input.lang ?? 'en', !!input.marketing),
    },
    ip: ctx.ip ?? undefined,
    userAgent: ctx.userAgent ?? undefined,
    notifyOwner: false,
  });
  const captureMs = performance.now() - t0;

  // ---- 2. visitor log, agent, matches, thank-you
  const out = await withOrg({ orgId: ctx.orgId, userId: actorUserId }, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`walkin:${input.clientId}`}))`);
    const again = await existingByClientId(tx, input.clientId);
    if (again) return { duplicateId: again.id } as const;

    // Returning lead: fill requirement gaps from today's chips without overwriting what an agent set.
    if (cap.reEngaged) {
      await tx
        .update(leads)
        .set({
          bhkMin: sql`coalesce(${leads.bhkMin}, ${req.bhkMin})`,
          bhkMax: sql`coalesce(${leads.bhkMax}, ${req.bhkMax})`,
          budgetMinPaise: sql`coalesce(${leads.budgetMinPaise}, ${req.budgetMinPaise})`,
          budgetMaxPaise: sql`coalesce(${leads.budgetMaxPaise}, ${req.budgetMaxPaise})`,
          rentMaxPaise: sql`coalesce(${leads.rentMaxPaise}, ${req.rentMaxPaise})`,
          temperature: 'hot',
        })
        .where(eq(leads.id, cap.leadId));
    }

    // Front desk picked an agent: that wins over routing.
    let agentId = cap.ownerUserId;
    if (input.agentUserId && input.agentUserId !== agentId) {
      const [u] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.agentUserId), eq(users.isActive, true), isNull(users.deletedAt))).limit(1);
      if (u) {
        await tx.update(leads).set({ ownerUserId: u.id, assignedAt: new Date() }).where(eq(leads.id, cap.leadId));
        await tx.insert(assignmentLog).values({ organisationId: ctx.orgId, leadId: cap.leadId, fromUserId: agentId, toUserId: u.id, reason: 'walk_in', note: 'Picked at the front desk', createdBy: actorUserId });
        agentId = u.id;
      }
    }
    const [agent] = agentId ? await tx.select({ id: users.id, name: users.fullName }).from(users).where(eq(users.id, agentId)).limit(1) : [];

    // Matches now, not via the queue: the thank-you needs them in this request.
    await computeForRequirement(tx, ctx.orgId, cap.leadId);
    const ranked = await matchesForRequirement(tx, cap.leadId, 12);
    const ids = ranked.map((m) => m.listingId).filter((x): x is string => !!x);
    const pub = ids.length
      ? await tx
          .select({ id: listings.id, slug: listings.slug, propertyType: listings.propertyType, mmSlug: microMarkets.slug })
          .from(listings)
          .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
          .where(and(inArray(listings.id, ids), eq(listings.isPublished, true), isNull(listings.deletedAt)))
      : [];
    const pubById = new Map(pub.map((p) => [p.id, p]));
    const top: ThankYouListing[] = [];
    for (const m of ranked) {
      const p = m.listingId ? pubById.get(m.listingId) : undefined;
      if (!p || top.length >= 3) continue;
      const priceLabel = m.listingRentPaise ? formatRent(m.listingRentPaise) : m.listingPricePaise ? formatINRCompact(m.listingPricePaise) : 'Price on request';
      top.push({ id: p.id, code: m.listingCode ?? '', title: m.listingTitle ?? m.listingCode ?? 'Listing', priceLabel, url: siteUrl(`${listingPath({ propertyType: p.propertyType, localitySlug: p.mmSlug, slug: p.slug })}?utm_source=whatsapp&utm_medium=walk_in`) });
    }
    const matchesOut: WalkInMatch[] = top.map((t) => ({ code: t.code, title: t.title, priceLabel: t.priceLabel }));

    const now = new Date();
    const [w] = await tx
      .insert(walkIns)
      .values({
        organisationId: ctx.orgId,
        branchId: ctx.branchId,
        mode: ctx.mode,
        name: input.name,
        phone: e164,
        otpVerified: !!ctx.otpVerified,
        requirement: { ...input.chips, ...req, label, clientId: input.clientId, revisit, matches: matchesOut, note: input.note ?? null, capturedAt: input.capturedAt ?? null },
        contactId: cap.contactId,
        leadId: cap.leadId,
        assignedUserId: agent?.id ?? null,
        assignedAt: agent ? now : null,
        checkedInAt: input.capturedAt && Date.parse(input.capturedAt) < now.getTime() ? new Date(input.capturedAt) : now,
        matchedListingIds: top.map((t) => t.id),
        consentGiven: true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning({ id: walkIns.id });

    const sent = await thankYouSender()(tx, {
      orgId: ctx.orgId,
      orgName: pre.orgName,
      leadId: cap.leadId,
      contactId: cap.contactId,
      toE164: e164,
      firstName: firstName(input.name),
      agentUserId: agent?.id ?? null,
      agentName: agent?.name ?? null,
      listings: top,
    });
    if (sent.sent) await tx.update(walkIns).set({ whatsappSentAt: new Date() }).where(eq(walkIns.id, w!.id));
    if (top.length) await tx.update(leads).set({ lastActivityAt: now }).where(eq(leads.id, cap.leadId));

    await writeAudit(tx, {
      orgId: ctx.orgId,
      actorType: ctx.actor.type === 'user' ? 'user' : ctx.actor.type === 'kiosk' ? 'api_key' : 'system',
      actorId: ctx.actor.type === 'user' ? ctx.actor.userId : ctx.actor.type === 'kiosk' ? ctx.actor.keyId : null,
      action: 'create',
      entityType: 'walk_ins',
      entityId: w!.id,
      summary: `Walk-in via ${modeLabel}: ${input.name}, ${label}`,
      ip: ctx.ip ?? null,
      userAgent: ctx.userAgent?.slice(0, 500) ?? null,
    });
    return { walkInId: w!.id, agent: agent ?? null, matches: matchesOut, whatsappSent: sent.sent, activity: sent.activity } as const;
  });

  if ('duplicateId' in out) {
    const r = await replayResult(ctx.orgId, input.clientId, t0);
    if (r) return r;
    throw new Error('Walk-in replay failed');
  }

  // ---- 3. after commit: agent toast and the live front desk log. Never fail the walk-in on these.
  await Promise.allSettled([
    out.agent
      ? toastUser(out.agent.id, {
          title: revisit.isRevisit ? 'Returning walk-in at front desk' : 'Walk-in at front desk',
          description: `${input.name}, ${label}`,
          tone: 'info',
        })
      : Promise.resolve(),
    publish(topics.org(ctx.orgId), 'walkin.created', { id: out.walkInId, branchId: ctx.branchId, name: input.name, label, agentUserId: out.agent?.id ?? null }),
    out.activity ? publishActivity(ctx.orgId, out.activity) : Promise.resolve(),
  ]);

  return {
    walkInId: out.walkInId,
    leadId: cap.leadId,
    leadCode: cap.leadCode,
    isNew: cap.isNew,
    duplicate: false,
    revisit,
    label,
    agent: out.agent,
    matches: out.matches,
    whatsappSent: out.whatsappSent,
    ms: { capture: Math.round(captureMs), total: Math.round(performance.now() - t0) },
  };
}
