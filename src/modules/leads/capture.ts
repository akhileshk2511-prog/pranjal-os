// captureLead(): the single entry point for inbound leads. Normalises the phone, dedupes the contact,
// creates or re-engages the lead with a requirement inferred from the listing, records consent (DPDP),
// UTM touches, enquiry and timeline rows, assigns an owner, then fans out realtime events and a
// matching recompute after commit. Target: under 300 ms end to end.
import 'server-only';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { resolveCampaignInTx } from '@/modules/campaigns/resolve';
import { withOrg, type Tx } from '@/db/client';
import {
  activities, assignmentLog, contactConsents, contacts, leadEnquiries, leadSources, leads, listings, pipelines, roles,
  stages, users, utmTouches,
} from '@/db/schema';
import { topics, publish, toastUser } from '@/lib/realtime/server';
import { enqueueMatchRecompute } from '@/modules/matching/jobs';
import { captureSchema, phoneKey, type CaptureInput, type CaptureKind, type CaptureParsed, type CaptureResult, type TouchInput } from './capture-schema';

type SourceCategory = (typeof leadSources.$inferInsert)['category'];
type Intent = NonNullable<CaptureParsed['intent']>;
type ListingRow = typeof listings.$inferSelect;

const OPEN_STATUSES = ['new', 'open'] as const;

const SOURCE_DEFAULTS: Record<string, { name: string; category: SourceCategory }> = {
  website: { name: 'Website', category: 'website' },
  whatsapp: { name: 'WhatsApp', category: 'messaging' },
  phone: { name: 'Phone call', category: 'phone' },
  walk_in: { name: 'Walk-in', category: 'walk_in' },
  referral: { name: 'Referral', category: 'referral' },
};

// ---------- pluggable assignment (M4 replaces with the routing rule engine) ----------

export interface AssignContext {
  tx: Tx;
  orgId: string;
  leadId: string;
  listing: Pick<ListingRow, 'id' | 'agentUserId'> | null;
  previousOwnerUserId: string | null;
}
export interface AssignDecision {
  userId: string | null;
  reason: 'rule' | 'sticky' | 'fallback';
  note: string;
  /** Routing rule that matched, when the M4 engine decided. */
  ruleId?: string | null;
}
export type AssignHook = (ctx: AssignContext) => Promise<AssignDecision>;

/** Default: sticky to the previous owner, else the listing's agent, else least recently assigned available agent. */
export const defaultAssign: AssignHook = async ({ tx, listing, previousOwnerUserId }) => {
  const usable = async (id: string | null | undefined): Promise<boolean> => {
    if (!id) return false;
    const [u] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, id), eq(users.isActive, true), isNull(users.deletedAt), inArray(users.availability, ['available'])))
      .limit(1);
    return !!u;
  };
  if (await usable(previousOwnerUserId)) return { userId: previousOwnerUserId, reason: 'sticky', note: 'Returning lead, kept with previous owner' };
  if (await usable(listing?.agentUserId)) return { userId: listing!.agentUserId, reason: 'rule', note: 'Listing agent' };
  // Round robin: the available agent whose last assignment is oldest.
  const rows = await tx.execute<{ id: string }>(sql`
    select u.id from ${users} u
    join ${roles} r on r.id = u.role_id and r.key = 'agent'
    where u.is_active and u.deleted_at is null and u.availability = 'available'
    order by (select max(a.created_at) from ${assignmentLog} a where a.to_user_id = u.id) asc nulls first, u.created_at asc
    limit 1`);
  const id = rows[0]?.id ?? null;
  return { userId: id, reason: 'fallback', note: id ? 'Round robin across available agents' : 'No available agent: orphan lead' };
};

let assignHook: AssignHook | null = null;
/** Override assignment (tests). When unset, the routing rule engine in ./assign is loaded on first use. */
export function setAssignHook(hook: AssignHook | null): void {
  assignHook = hook;
}
/** "website" to "Website", "99acres" stays as is: for the assignee toast. */
function sourceLabel(key: string): string {
  return key ? key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ') : 'an unknown source';
}

async function resolveAssignHook(): Promise<AssignHook> {
  if (assignHook) return assignHook;
  try {
    return (await import('./assign')).routingAssign;
  } catch (e) {
    console.warn('[capture] routing engine unavailable, using default assignment', e);
    return defaultAssign;
  }
}

// ---------- requirement inference ----------

export interface InferredRequirement {
  intent: Intent;
  segment: 'residential' | 'commercial';
  propertyTypes: ListingRow['propertyType'][];
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMinPaise: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  depositMaxPaise: number | null;
  microMarketIds: string[];
  projectIds: string[];
  furnishing: NonNullable<ListingRow['furnishing']>[];
}

const roundTo = (n: number, step: number): number => Math.round(n / step) * step;

/** Requirement card derived from the listing a visitor enquired about. Budget band is 80% to 115% of the ask. */
export function inferRequirement(
  l: Pick<ListingRow, 'listingType' | 'segment' | 'propertyType' | 'bhk' | 'pricePaise' | 'rentPaiseMonthly' | 'depositPaise' | 'microMarketId' | 'projectId' | 'furnishing'> | null,
  explicitIntent?: Intent,
): InferredRequirement {
  const intent: Intent =
    explicitIntent ??
    (l ? (l.listingType === 'rent' ? 'rent' : l.listingType === 'lease' ? 'lease' : l.listingType === 'pre_leased' ? 'invest' : 'buy') : 'buy');
  const LAKH = 100_000 * 100; // paise
  const THOUSAND = 1_000 * 100;
  const sale = l?.pricePaise ?? null;
  const rent = l?.rentPaiseMonthly ?? null;
  const isRental = intent === 'rent' || intent === 'lease';
  return {
    intent,
    segment: l?.segment ?? 'residential',
    propertyTypes: l ? [l.propertyType] : [],
    bhkMin: l?.bhk ?? null,
    bhkMax: l?.bhk ?? null,
    budgetMinPaise: !isRental && sale ? roundTo(sale * 0.8, LAKH) : null,
    budgetMaxPaise: !isRental && sale ? roundTo(sale * 1.15, LAKH) : null,
    rentMaxPaise: isRental && rent ? roundTo(rent * 1.15, THOUSAND) : null,
    depositMaxPaise: isRental && l?.depositPaise ? roundTo(l.depositPaise * 1.15, THOUSAND) : null,
    microMarketIds: l ? [l.microMarketId] : [],
    projectIds: l?.projectId ? [l.projectId] : [],
    furnishing: l?.furnishing ? [l.furnishing] : [],
  };
}

/** Overlays an explicit requirement (walk-in chips) on the inferred one. Only fields that were given win. */
export function withExplicitRequirement(base: InferredRequirement, r: CaptureParsed['requirement']): InferredRequirement {
  if (!r) return base;
  const out = { ...base };
  if (r.segment) out.segment = r.segment;
  if (r.propertyTypes?.length) out.propertyTypes = r.propertyTypes as InferredRequirement['propertyTypes'];
  if (r.bhkMin !== undefined) out.bhkMin = r.bhkMin;
  if (r.bhkMax !== undefined) out.bhkMax = r.bhkMax;
  if (r.budgetMinPaise !== undefined) out.budgetMinPaise = r.budgetMinPaise;
  if (r.budgetMaxPaise !== undefined) out.budgetMaxPaise = r.budgetMaxPaise;
  if (r.rentMaxPaise !== undefined) out.rentMaxPaise = r.rentMaxPaise;
  if (r.microMarketIds?.length) out.microMarketIds = Array.from(new Set([...r.microMarketIds, ...out.microMarketIds]));
  return out;
}

function dealTypeFor(intent: Intent, segment: 'residential' | 'commercial', listingType?: ListingRow['listingType']) {
  if (listingType === 'new_project') return 'new_project' as const;
  if (segment === 'commercial') return intent === 'rent' || intent === 'lease' ? ('commercial_lease' as const) : ('commercial_sale' as const);
  return intent === 'rent' || intent === 'lease' ? ('rental' as const) : ('resale' as const);
}

const SLOT_LABEL: Record<string, string> = { morning: 'Morning (10 to 1)', afternoon: 'Afternoon (1 to 4)', evening: 'Evening (4 to 7)', custom: 'Custom time' };

function activityFor(kind: CaptureKind, p: CaptureParsed, listingCode: string | null): { type: (typeof activities.$inferInsert)['type']; title: string } {
  const on = listingCode ? ` on ${listingCode}` : '';
  switch (kind) {
    case 'visit_request':
      return { type: 'visit', title: `Visit requested${on}: ${p.visitSlot?.date ?? ''} ${p.visitSlot ? SLOT_LABEL[p.visitSlot.slot] : ''}`.trim() };
    case 'callback':
      return { type: 'enquiry', title: `Callback requested${on}` };
    case 'whatsapp_click':
      return { type: 'whatsapp', title: `Clicked WhatsApp${on}` };
    case 'call_click':
      return { type: 'call', title: `Tapped Call${on}` };
    case 'owner_listing':
      return { type: 'enquiry', title: 'Owner wants to list a property' };
    case 'walk_in':
      return { type: 'visit', title: `Walked in to the office${p.sourceDetail ? ` (${p.sourceDetail})` : ''}` };
    default:
      return { type: 'enquiry', title: `Website enquiry${on}` };
  }
}

async function sourceId(tx: Tx, orgId: string, key: string): Promise<string> {
  const [s] = await tx.select({ id: leadSources.id }).from(leadSources).where(eq(leadSources.key, key)).limit(1);
  if (s) return s.id;
  const d = SOURCE_DEFAULTS[key] ?? { name: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), category: 'manual' as SourceCategory };
  const [row] = await tx
    .insert(leadSources)
    .values({ organisationId: orgId, key, name: d.name, category: d.category })
    .onConflictDoNothing()
    .returning({ id: leadSources.id });
  if (row) return row.id;
  const [again] = await tx.select({ id: leadSources.id }).from(leadSources).where(eq(leadSources.key, key)).limit(1);
  return again!.id;
}

async function nextLeadCode(tx: Tx): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ':lead_code'))`);
  const [row] = await tx.select({ n: sql<number | null>`max((substring(${leads.code} from '([0-9]+)$'))::int)` }).from(leads);
  return `L-${Math.max(10000, Number(row?.n ?? 0)) + 1}`;
}

function touchRow(orgId: string, leadId: string, contactId: string, kind: 'first' | 'last' | 'other', t: TouchInput, p: CaptureParsed) {
  return {
    organisationId: orgId,
    leadId,
    contactId,
    touch: kind,
    utmSource: t.utmSource ?? null,
    utmMedium: t.utmMedium ?? null,
    utmCampaign: t.utmCampaign ?? null,
    utmTerm: t.utmTerm ?? null,
    utmContent: t.utmContent ?? null,
    gclid: t.gclid ?? null,
    fbclid: t.fbclid ?? null,
    landingPage: t.landingPage ?? p.landingPage ?? null,
    referrer: t.referrer ?? p.referrer ?? null,
    ip: p.ip ?? null,
    userAgent: p.userAgent ?? null,
    ...(t.at && !Number.isNaN(Date.parse(t.at)) ? { occurredAt: new Date(t.at) } : {}),
  };
}

const hasTouch = (t?: TouchInput): t is TouchInput => !!t && Object.values(t).some((v) => typeof v === 'string' && v.length > 0);

/**
 * Capture an inbound lead. Throws a ZodError on invalid input (callers validate first for nice messages).
 * Runs in one org-scoped transaction as the system actor; side effects run after commit.
 */
export async function captureLead(raw: CaptureInput): Promise<CaptureResult> {
  const t0 = performance.now();
  const p = captureSchema.parse(raw);
  const key = phoneKey(p.phone);
  if (!key) throw new Error('Invalid phone number');
  const e164 = `+91${key}`;
  const email = p.email?.toLowerCase();

  const out = await withOrg({ orgId: p.orgId, userId: null }, async (tx) => {
    const srcId = await sourceId(tx, p.orgId, p.source);
    const campaignId = await resolveCampaignInTx(tx, {
      campaignId: p.campaignId,
      utmCampaign: (p.lastTouch ?? p.utm ?? p.firstTouch)?.utmCampaign,
    });
    const [listing] = p.listingId ? await tx.select().from(listings).where(eq(listings.id, p.listingId)).limit(1) : [];
    const listingCode = listing?.code ?? null;
    const now = new Date();

    // ---- dedupe contact by phone, then email
    const [existing] = await tx
      .select({ id: contacts.id, roles: contacts.roles, email: contacts.primaryEmail })
      .from(contacts)
      .where(and(isNull(contacts.deletedAt), email ? or(eq(contacts.phoneNormalized, key), eq(contacts.primaryEmail, email)) : eq(contacts.phoneNormalized, key)))
      .orderBy(sql`case when ${contacts.phoneNormalized} = ${key} then 0 else 1 end`, asc(contacts.createdAt))
      .limit(1);

    const req = withExplicitRequirement(inferRequirement(listing ?? null, p.intent), p.requirement);
    const roleForIntent = req.intent === 'rent' || req.intent === 'lease' ? 'tenant' : req.intent === 'sell' ? 'owner' : req.intent === 'let_out' ? 'landlord' : 'buyer';

    let contactId: string;
    if (existing) {
      contactId = existing.id;
      const nextRoles = Array.from(new Set([...(existing.roles ?? []), 'lead', roleForIntent])) as (typeof contacts.$inferInsert)['roles'];
      await tx
        .update(contacts)
        .set({ roles: nextRoles, ...(email && !existing.email ? { primaryEmail: email } : {}), updatedAt: now })
        .where(eq(contacts.id, contactId));
    } else {
      const [c] = await tx
        .insert(contacts)
        .values({
          organisationId: p.orgId,
          fullName: p.name,
          firstName: p.name.split(/\s+/)[0] ?? p.name,
          lastName: p.name.split(/\s+/).slice(1).join(' ') || null,
          primaryPhone: e164,
          phoneNormalized: key,
          whatsappPhone: e164,
          primaryEmail: email ?? null,
          roles: ['lead', roleForIntent],
        })
        .returning({ id: contacts.id });
      contactId = c!.id;
    }

    // ---- open lead for this contact? then re-engage instead of creating a duplicate
    const [open] = existing
      ? await tx
          .select({ id: leads.id, code: leads.code, ownerUserId: leads.ownerUserId, microMarketIds: leads.microMarketIds })
          .from(leads)
          .where(and(eq(leads.contactId, contactId), inArray(leads.status, [...OPEN_STATUSES]), isNull(leads.deletedAt)))
          .orderBy(desc(leads.createdAt))
          .limit(1)
      : [];

    let leadId: string;
    let leadCode: string;
    let ownerUserId: string | null = null;
    let isNew = false;
    let reEngaged = false;

    if (open) {
      leadId = open.id;
      leadCode = open.code;
      ownerUserId = open.ownerUserId;
      reEngaged = true;
      const mm = Array.from(new Set([...(open.microMarketIds ?? []), ...req.microMarketIds]));
      await tx
        .update(leads)
        .set({
          reEngagedCount: sql`${leads.reEngagedCount} + 1`,
          lastEnquiryAt: now,
          lastActivityAt: now,
          microMarketIds: mm,
          ...(campaignId ? { campaignId: sql`coalesce(${leads.campaignId}, ${campaignId}::uuid)` } : {}),
          updatedAt: now,
        })
        .where(eq(leads.id, leadId));
    } else {
      // Previous (closed) lead's owner, for stickiness.
      const [prev] = existing
        ? await tx
            .select({ ownerUserId: leads.ownerUserId })
            .from(leads)
            .where(eq(leads.contactId, contactId))
            .orderBy(desc(leads.createdAt))
            .limit(1)
        : [];
      const dt = dealTypeFor(req.intent, req.segment, listing?.listingType);
      const pipeRows = await tx
        .select({ id: pipelines.id, dealType: pipelines.dealType, isDefault: pipelines.isDefault })
        .from(pipelines)
        .where(isNull(pipelines.deletedAt))
        .orderBy(asc(pipelines.position));
      const pipe =
        pipeRows.find((r) => r.dealType === dt && r.isDefault) ??
        pipeRows.find((r) => r.dealType === dt) ??
        pipeRows.find((r) => r.dealType === (req.intent === 'rent' || req.intent === 'lease' ? 'rental' : 'resale')) ??
        pipeRows[0];
      if (!pipe) throw new Error('No pipeline configured');
      const [stage] = await tx
        .select({ id: stages.id })
        .from(stages)
        .where(and(eq(stages.pipelineId, pipe.id), eq(stages.category, 'open'), eq(stages.isActive, true)))
        .orderBy(asc(stages.position))
        .limit(1);
      if (!stage) throw new Error('Pipeline has no open stage');
      leadCode = await nextLeadCode(tx);
      const [l] = await tx
        .insert(leads)
        .values({
          organisationId: p.orgId,
          code: leadCode,
          contactId,
          pipelineId: pipe.id,
          stageId: stage.id,
          status: 'new',
          temperature: p.kind === 'visit_request' || p.kind === 'walk_in' ? 'hot' : 'warm',
          sourceId: srcId,
          subSource: p.sourceDetail ?? null,
          campaignId,
          intent: req.intent,
          segment: req.segment,
          propertyTypes: req.propertyTypes,
          bhkMin: req.bhkMin,
          bhkMax: req.bhkMax,
          budgetMinPaise: req.budgetMinPaise,
          budgetMaxPaise: req.budgetMaxPaise,
          rentMaxPaise: req.rentMaxPaise,
          depositMaxPaise: req.depositMaxPaise,
          microMarketIds: req.microMarketIds,
          projectIds: req.projectIds,
          furnishing: req.furnishing,
          lastEnquiryAt: now,
          lastActivityAt: now,
        })
        .returning({ id: leads.id });
      leadId = l!.id;
      isNew = true;
      await (await import('@/modules/workflows')).emitEvent(tx, p.orgId, { type: 'lead_created', leadId, data: { kind: p.kind } });

      const decision = await (await resolveAssignHook())({ tx, orgId: p.orgId, leadId, listing: listing ?? null, previousOwnerUserId: prev?.ownerUserId ?? null });
      ownerUserId = decision.userId;
      if (ownerUserId) {
        await tx.update(leads).set({ ownerUserId, assignedAt: now, timeToAssignSeconds: 0 }).where(eq(leads.id, leadId));
      }
      await tx.insert(assignmentLog).values({
        organisationId: p.orgId,
        leadId,
        toUserId: ownerUserId,
        ruleId: decision.ruleId ?? null,
        reason: decision.reason,
        note: decision.note,
        latencyMs: Math.round(performance.now() - t0),
      });
    }

    // ---- enquiry record (idempotent per external id when given)
    await tx
      .insert(leadEnquiries)
      .values({
        organisationId: p.orgId,
        leadId,
        contactId,
        sourceId: srcId,
        subSource: p.sourceDetail ?? null,
        campaignId,
        listingId: listing?.id ?? null,
        projectId: listing?.projectId ?? null,
        externalId: p.externalId ?? null,
        message: p.message ?? null,
        rawPayload: { kind: p.kind, visitSlot: p.visitSlot ?? null },
        isDuplicate: reEngaged,
        dedupeMatch: existing ? { on: 'phone', contactId, confidence: 1 } : null,
      })
      .onConflictDoNothing();

    // ---- attribution
    const first = p.firstTouch ?? p.utm;
    const last = p.lastTouch ?? p.utm;
    const touches = [];
    if (isNew && hasTouch(first)) touches.push(touchRow(p.orgId, leadId, contactId, 'first', first, p));
    if (hasTouch(last)) touches.push(touchRow(p.orgId, leadId, contactId, isNew ? 'last' : 'other', last, p));
    if (touches.length) await tx.insert(utmTouches).values(touches);

    // ---- consent (append only, one row per purpose)
    const purposes = Array.from(new Set(['data_processing', ...p.consent.purposes])) as CaptureParsed['consent']['purposes'];
    await tx.insert(contactConsents).values(
      purposes.map((purpose) => ({
        organisationId: p.orgId,
        contactId,
        purpose,
        status: 'granted' as const,
        source: p.consentSource ?? `website_form:${p.kind}`,
        noticeVersion: p.consent.noticeVersion,
        evidence: { pageUrl: p.consent.pageUrl ?? p.landingPage, ip: p.ip, text: p.consent.text },
      })),
    );

    // ---- timeline
    const a = activityFor(p.kind, p, listingCode);
    await tx.insert(activities).values({
      organisationId: p.orgId,
      type: a.type,
      subjectType: 'lead',
      subjectId: leadId,
      leadId,
      contactId,
      listingId: listing?.id ?? null,
      title: reEngaged ? `${a.title} (re-engaged)` : a.title,
      body: p.message ?? null,
      meta: {
        source: p.source,
        sourceDetail: p.sourceDetail ?? null,
        kind: p.kind,
        reEngaged,
        visitSlot: p.visitSlot ?? null,
        utm: hasTouch(last) ? last : null,
        listingCode,
      },
    });
    if (listing) {
      await tx.update(listings).set({ enquiryCount: sql`${listings.enquiryCount} + 1` }).where(eq(listings.id, listing.id));
    }
    return { leadId, leadCode, contactId, isNew, reEngaged, ownerUserId, listingCode };
  });

  // ---- after commit: realtime fan out and matching. Never fail the capture on these.
  const payload = { leadId: out.leadId, code: out.leadCode, isNew: out.isNew, reEngaged: out.reEngaged, ownerUserId: out.ownerUserId, source: p.source, name: p.name, listingCode: out.listingCode };
  await Promise.allSettled([
    publish(topics.org(p.orgId), out.isNew ? 'lead.created' : 'lead.reengaged', payload),
    publish(topics.orgLeads(p.orgId), out.isNew ? 'lead.created' : 'lead.reengaged', payload),
    out.ownerUserId && p.notifyOwner
      ? toastUser(out.ownerUserId, {
          title: out.isNew ? `New lead from ${sourceLabel(p.source)} assigned to you` : `${p.name} enquired again`,
          description: `${p.name}, ${out.leadCode}${out.listingCode ? ` on ${out.listingCode}` : ''}`,
          tone: 'info',
        })
      : Promise.resolve(),
    enqueueMatchRecompute('requirement', out.leadId, p.orgId),
    out.isNew && p.kind !== 'call_click' && p.kind !== 'walk_in' ? import('@/modules/calls/insta').then((m) => m.maybeQueueInstaCall(p.orgId, out.leadId, out.ownerUserId)) : Promise.resolve(),
  ]);

  return {
    leadId: out.leadId,
    leadCode: out.leadCode,
    contactId: out.contactId,
    isNew: out.isNew,
    reEngaged: out.reEngaged,
    ownerUserId: out.ownerUserId,
    ms: Math.round(performance.now() - t0),
  };
}

/** Anonymous click (no phone yet): logged on the listing's timeline with its UTM, for listing analytics. */
export async function logAnonymousClick(input: {
  orgId: string;
  listingId: string;
  kind: 'whatsapp_click' | 'call_click';
  utm?: TouchInput;
  referrer?: string;
}): Promise<void> {
  await withOrg({ orgId: input.orgId, userId: null }, async (tx) => {
    const [l] = await tx.select({ id: listings.id, code: listings.code }).from(listings).where(eq(listings.id, input.listingId)).limit(1);
    if (!l) return;
    await tx.insert(activities).values({
      organisationId: input.orgId,
      type: input.kind === 'whatsapp_click' ? 'whatsapp' : 'call',
      subjectType: 'listing',
      subjectId: l.id,
      listingId: l.id,
      title: input.kind === 'whatsapp_click' ? `Website visitor tapped WhatsApp on ${l.code}` : `Website visitor tapped Call on ${l.code}`,
      meta: { anonymous: true, utm: input.utm ?? null, referrer: input.referrer ?? null },
    });
  });
}
