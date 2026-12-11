// Single-query-per-concern loader for the lead record. Runs inside withOrg; record visibility enforced.
import 'server-only';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Tx } from '@/db/client';
import {
  campaigns, contacts, leadCollaborators, leadSources, leads, microMarkets, pipelines, stages, taggings,
  tags, users, utmTouches,
} from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { can, fieldAccess, maskEmail, maskPhone } from '@/lib/rbac';
import { latestScore } from '@/modules/scoring/queries';
import { listLostReasons, toStageDTO } from '@/modules/pipelines/queries';
import { leadVisibleWhere } from './access';
import type { LeadRecord } from './types';

const ownerU = alias(users, 'owner_u');
const presalesU = alias(users, 'presales_u');

export async function getLeadRecord(tx: Tx, session: Session, idOrCode: string): Promise<LeadRecord | null> {
  const isUuid = /^[0-9a-f-]{36}$/i.test(idOrCode);
  const [r] = await tx
    .select({
      l: leads,
      c: {
        id: contacts.id, fullName: contacts.fullName, primaryPhone: contacts.primaryPhone, whatsappPhone: contacts.whatsappPhone,
        primaryEmail: contacts.primaryEmail, roles: contacts.roles, dnd: contacts.dnd, doNotContact: contacts.doNotContact,
        language: contacts.language,
      },
      ownerName: ownerU.fullName,
      presalesName: presalesU.fullName,
      pipelineName: pipelines.name,
      dealType: pipelines.dealType,
      stageName: stages.name,
      stageCategory: stages.category,
      stageColor: stages.color,
      sourceName: leadSources.name,
      sourceCategory: leadSources.category,
      campaignName: campaigns.name,
    })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .innerJoin(pipelines, eq(pipelines.id, leads.pipelineId))
    .innerJoin(stages, eq(stages.id, leads.stageId))
    .leftJoin(ownerU, eq(ownerU.id, leads.ownerUserId))
    .leftJoin(presalesU, eq(presalesU.id, leads.presalesUserId))
    .leftJoin(leadSources, eq(leadSources.id, leads.sourceId))
    .leftJoin(campaigns, eq(campaigns.id, leads.campaignId))
    .where(and(isUuid ? eq(leads.id, idOrCode) : eq(leads.code, idOrCode.toUpperCase()), leadVisibleWhere(session)))
    .limit(1);
  if (!r) return null;
  const l = r.l;

  const [stageFull, utmRows, tagRows, consentRows, collabRows, mmRows, userRows, score, lostRows, pipeRow] = await Promise.all([
    tx.select().from(stages).where(and(eq(stages.pipelineId, l.pipelineId), isNull(stages.deletedAt))).orderBy(asc(stages.position)),
    tx.select().from(utmTouches).where(eq(utmTouches.leadId, l.id)).orderBy(asc(utmTouches.occurredAt)).limit(20),
    tx.select({ id: tags.id, name: tags.name, color: tags.color }).from(taggings).innerJoin(tags, eq(tags.id, taggings.tagId))
      .where(and(eq(taggings.entityType, 'lead'), eq(taggings.entityId, l.id))),
    tx.execute<{ purpose: string; status: 'granted' | 'withdrawn'; captured_at: Date; source: string }>(sql`
      select distinct on (purpose) purpose, status, captured_at, source from contact_consents
      where contact_id = ${l.contactId} order by purpose, captured_at desc`),
    tx.select({ id: users.id, name: users.fullName }).from(leadCollaborators).innerJoin(users, eq(users.id, leadCollaborators.userId))
      .where(and(eq(leadCollaborators.leadId, l.id), isNull(leadCollaborators.deletedAt))),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
    tx.select({ id: users.id, fullName: users.fullName }).from(users).where(and(eq(users.isActive, true), isNull(users.deletedAt))).orderBy(asc(users.fullName)),
    latestScore(tx, l.id),
    listLostReasons(tx),
    tx.select().from(pipelines).where(eq(pipelines.id, l.pipelineId)).limit(1),
  ]);
  const stageDtos = stageFull.map(toStageDTO);
  const stageRows = stageFull.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, category: s.category, color: s.color, position: s.position }));
  const p = pipeRow[0]!;

  const phoneAccess = fieldAccess(session, 'contacts', 'primaryPhone');
  const emailAccess = fieldAccess(session, 'contacts', 'primaryEmail');
  const showPhone = phoneAccess === 'read' || phoneAccess === 'edit';
  const phone = r.c.primaryPhone;

  return {
    id: l.id,
    code: l.code,
    status: l.status,
    temperature: l.temperature,
    score: l.score,
    scoreFactors: score?.factors ?? [],
    scoreAt: score?.at ?? null,
    summary: l.summary,
    nextBestAction: l.nextBestAction,
    createdAt: l.createdAt.toISOString(),
    lastActivityAt: l.lastActivityAt?.toISOString() ?? null,
    nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
    slaDueAt: l.slaDueAt?.toISOString() ?? null,
    slaBreached: l.slaBreached,
    reEngagedCount: l.reEngagedCount,
    visitsCount: l.visitsCount,
    timeToAssignSeconds: l.timeToAssignSeconds,
    timeToFirstContactSeconds: l.timeToFirstContactSeconds,
    version: l.version,
    contact: {
      id: r.c.id,
      fullName: r.c.fullName,
      // Phones always start masked in the UI; roles with read access can reveal (audited).
      phone: phone ? maskPhone(phone) : null,
      phoneMasked: true,
      whatsappPhone: r.c.whatsappPhone ? maskPhone(r.c.whatsappPhone) : null,
      email: emailAccess === 'hidden' ? null : emailAccess === 'masked' ? maskEmail(r.c.primaryEmail) : r.c.primaryEmail,
      roles: r.c.roles,
      dnd: r.c.dnd,
      doNotContact: r.c.doNotContact,
      language: r.c.language,
    },
    viewer: { id: session.userId, name: session.fullName },
    canRevealPhone: showPhone && Boolean(phone),
    canEdit: can(session, 'leads', 'edit'),
    owner: l.ownerUserId && r.ownerName ? { id: l.ownerUserId, name: r.ownerName } : null,
    presales: l.presalesUserId && r.presalesName ? { id: l.presalesUserId, name: r.presalesName } : null,
    pipeline: { id: l.pipelineId, name: r.pipelineName, dealType: r.dealType },
    stage: { id: l.stageId, name: r.stageName, category: r.stageCategory, color: r.stageColor },
    stages: stageRows,
    pipelineFull: {
      id: p.id, name: p.name, dealType: p.dealType, isDefault: p.isDefault, position: p.position,
      revivalRules: p.revivalRules ?? {}, stages: stageDtos,
    },
    lostReasons: lostRows.filter((x) => x.isActive && (x.dealTypes.length === 0 || x.dealTypes.includes(p.dealType))),
    customFields: (l.customFields ?? {}) as Record<string, unknown>,
    source: r.sourceName ? { name: r.sourceName, category: r.sourceCategory ?? 'other' } : null,
    subSource: l.subSource,
    campaign: l.campaignId && r.campaignName ? { id: l.campaignId, name: r.campaignName } : null,
    utm: utmRows.map((u) => ({
      touch: u.touch, source: u.utmSource, medium: u.utmMedium, campaign: u.utmCampaign, landingPage: u.landingPage,
      referrer: u.referrer, at: u.occurredAt.toISOString(),
    })),
    tags: tagRows,
    consents: (consentRows as unknown as { purpose: string; status: 'granted' | 'withdrawn'; captured_at: Date; source: string }[]).map((c) => ({
      purpose: c.purpose, status: c.status, at: new Date(c.captured_at).toISOString(), source: c.source,
    })),
    collaborators: collabRows,
    requirement: {
      intent: l.intent, segment: l.segment, propertyTypes: l.propertyTypes, bhkMin: l.bhkMin, bhkMax: l.bhkMax,
      carpetMinSqft: l.carpetMinSqft, carpetMaxSqft: l.carpetMaxSqft, budgetMinPaise: l.budgetMinPaise,
      budgetMaxPaise: l.budgetMaxPaise, rentMaxPaise: l.rentMaxPaise, depositMaxPaise: l.depositMaxPaise,
      microMarketIds: l.microMarketIds, localityNotes: l.localityNotes, possession: l.possession,
      moveInBy: l.moveInBy ? String(l.moveInBy) : null, furnishing: l.furnishing, parkingRequired: l.parkingRequired,
      purpose: l.purpose, financing: l.financing, loanPreapproved: l.loanPreapproved, tenantProfile: l.tenantProfile,
      petsRequired: l.petsRequired, isNri: l.isNri, language: l.language,
    },
    microMarkets: mmRows,
    mentionUsers: userRows,
  };
}

/** Full (unmasked) phones for the reveal action. Caller checks field access and writes the audit row. */
export async function contactPhones(tx: Tx, contactId: string): Promise<{ phone: string | null; whatsapp: string | null }> {
  const [c] = await tx.select({ phone: contacts.primaryPhone, whatsapp: contacts.whatsappPhone }).from(contacts).where(eq(contacts.id, contactId)).limit(1);
  return { phone: c?.phone ?? null, whatsapp: c?.whatsapp ?? null };
}
