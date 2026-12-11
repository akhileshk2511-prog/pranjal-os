// Lead capture, attribution, campaigns, pipelines and routing.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, date, index, inet, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { appendOnlyColumns, live, paise, sqft, tenantColumns, tstz } from './_columns';
import { contacts } from './contacts';
import { branches, teams, users } from './core';
import {
  assignmentReason, campaignKind, campaignStatus, dealType, financing, furnishing, leadIntent, leadStatus,
  possessionTimeline, propertySegment, propertyType, purchasePurpose, routingStrategy, sourceCategory, stageCategory,
  telephonyProvider, temperature, tenantProfile, touchKind,
} from './enums';
import { listings, projects } from './properties';

export const leadSources = pgTable(
  'lead_sources',
  {
    ...tenantColumns(),
    key: text().notNull(), // 99acres, magicbricks, meta_lead_ads, website, walk_in ...
    name: text().notNull(),
    category: sourceCategory().notNull(),
    parentId: uuid().references((): AnyPgColumn => leadSources.id),
    qualityWeight: integer().notNull().default(50), // 0..100, feeds rules score
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key)],
);

export const campaigns = pgTable(
  'campaigns',
  {
    ...tenantColumns(),
    name: text().notNull(),
    code: text().notNull(),
    kind: campaignKind().notNull(),
    status: campaignStatus().notNull().default('draft'),
    projectId: uuid().references((): AnyPgColumn => projects.id),
    microMarketIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    ownerUserId: uuid().references(() => users.id),
    startDate: date(),
    endDate: date(),
    budgetPaise: paise(),
    wizardStep: integer().notNull().default(1), // 1 overview .. 6 review
    description: text(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code), index().on(t.organisationId, t.status)],
);

/** Input channels of a campaign (portal account, Meta form, website form, short code ...). */
export const campaignChannels = pgTable(
  'campaign_channels',
  {
    ...tenantColumns(),
    campaignId: uuid().notNull().references(() => campaigns.id, { onDelete: 'cascade' }),
    sourceId: uuid().notNull().references(() => leadSources.id),
    subSource: text(),
    externalRef: text(), // Meta form id, portal account id, Google form id
    fieldMapping: jsonb().$type<Record<string, string>>().notNull().default({}),
    config: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.campaignId), index().on(t.organisationId, t.externalRef)],
);

export const trackingNumbers = pgTable(
  'tracking_numbers',
  {
    ...tenantColumns(),
    campaignId: uuid().references(() => campaigns.id),
    sourceId: uuid().references(() => leadSources.id),
    provider: telephonyProvider().notNull().default('mock'),
    number: text().notNull(),
    label: text(), // "Lokhandwala hoarding", "Society board Oshiwara"
    forwardTo: text(), // user id, team id or IVR flow
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.number).where(live)],
);

export const trackingEmails = pgTable(
  'tracking_emails',
  {
    ...tenantColumns(),
    campaignId: uuid().references(() => campaigns.id),
    sourceId: uuid().references(() => leadSources.id),
    address: text().notNull(),
    parser: text(), // portal email parser key: 99acres, magicbricks, housing, nobroker, square_yards
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.address).where(live)],
);

export const smsShortCodes = pgTable(
  'sms_short_codes',
  {
    ...tenantColumns(),
    campaignId: uuid().references(() => campaigns.id),
    shortCode: text().notNull(),
    keyword: text().notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.shortCode, t.keyword).where(live)],
);

export const pipelines = pgTable(
  'pipelines',
  {
    ...tenantColumns(),
    name: text().notNull(),
    dealType: dealType().notNull(),
    isDefault: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    revivalRules: jsonb().$type<{ reopenOnEnquiry?: boolean; dormantAfterDays?: number }>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.dealType)],
);

export const stages = pgTable(
  'stages',
  {
    ...tenantColumns(),
    pipelineId: uuid().notNull().references(() => pipelines.id, { onDelete: 'cascade' }),
    key: text().notNull(),
    name: text().notNull(),
    category: stageCategory().notNull().default('open'),
    position: integer().notNull(),
    probability: integer().notNull().default(0),
    color: text(),
    requiredFields: text().array().notNull().default(sql`'{}'::text[]`),
    slaMinutes: integer(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.pipelineId, t.key), index().on(t.organisationId, t.pipelineId, t.position)],
);

export const lostReasons = pgTable('lost_reasons', {
  ...tenantColumns(),
  name: text().notNull(),
  dealTypes: dealType().array().notNull().default(sql`'{}'::deal_type[]`),
  position: integer().notNull().default(0),
  isActive: boolean().notNull().default(true),
});

export const leads = pgTable(
  'leads',
  {
    ...tenantColumns(),
    code: text().notNull(), // L-10421
    contactId: uuid().notNull().references(() => contacts.id),
    pipelineId: uuid().notNull().references(() => pipelines.id),
    stageId: uuid().notNull().references(() => stages.id),
    status: leadStatus().notNull().default('new'),
    temperature: temperature().notNull().default('warm'),
    score: integer().notNull().default(0), // rules score 0..100
    aiScore: integer(),
    aiScoreReason: text(),
    summary: text(), // AI lead summary (latest accepted)
    nextBestAction: text(),
    // ownership
    ownerUserId: uuid().references(() => users.id),
    presalesUserId: uuid().references(() => users.id),
    teamId: uuid().references(() => teams.id),
    branchId: uuid().references(() => branches.id),
    // attribution
    sourceId: uuid().notNull().references(() => leadSources.id),
    subSource: text(),
    campaignId: uuid().references(() => campaigns.id),
    channelPartnerId: uuid(), // partners.id
    coBrokerPartnerId: uuid(), // partners.id
    referredByContactId: uuid().references(() => contacts.id),
    // requirement card
    intent: leadIntent().notNull(),
    segment: propertySegment().notNull().default('residential'),
    propertyTypes: propertyType().array().notNull().default(sql`'{}'::property_type[]`),
    bhkMin: numeric({ precision: 3, scale: 1, mode: 'number' }),
    bhkMax: numeric({ precision: 3, scale: 1, mode: 'number' }),
    carpetMinSqft: sqft(),
    carpetMaxSqft: sqft(),
    budgetMinPaise: paise(),
    budgetMaxPaise: paise(),
    rentMaxPaise: paise(),
    depositMaxPaise: paise(),
    microMarketIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    localityNotes: text(),
    projectIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    possession: possessionTimeline(),
    moveInBy: date(),
    furnishing: furnishing().array().notNull().default(sql`'{}'::furnishing[]`),
    parkingRequired: integer(),
    purpose: purchasePurpose(),
    financing: financing(),
    loanPreapproved: boolean(),
    tenantProfile: tenantProfile(),
    petsRequired: boolean(),
    isNri: boolean().notNull().default(false),
    language: text(),
    // lifecycle and speed-to-lead
    reEngagedCount: integer().notNull().default(0),
    lastEnquiryAt: tstz(),
    assignedAt: tstz(),
    firstContactedAt: tstz(),
    timeToAssignSeconds: integer(),
    timeToFirstContactSeconds: integer(),
    slaDueAt: tstz(),
    slaBreached: boolean().notNull().default(false),
    nextFollowUpAt: tstz(),
    lastActivityAt: tstz(),
    visitsCount: integer().notNull().default(0),
    wonAt: tstz(),
    lostAt: tstz(),
    lostReasonId: uuid().references(() => lostReasons.id),
    lostNote: text(),
    customFields: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    version: integer().notNull().default(1), // optimistic concurrency for board moves
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    index().on(t.organisationId, t.stageId, t.updatedAt).where(live),
    index().on(t.organisationId, t.ownerUserId, t.status).where(live),
    index().on(t.organisationId, t.status, t.createdAt).where(live),
    index().on(t.organisationId, t.sourceId, t.createdAt),
    index().on(t.organisationId, t.campaignId),
    index().on(t.organisationId, t.nextFollowUpAt).where(live),
    index().on(t.organisationId, t.temperature).where(live),
    index().on(t.organisationId, t.contactId),
    index('leads_orphan_idx').on(t.organisationId, t.createdAt).where(sql`owner_user_id is null and deleted_at is null`),
    index('leads_sla_idx').on(t.slaDueAt).where(sql`sla_due_at is not null and first_contacted_at is null`),
    index().using('gin', t.microMarketIds),
  ],
);

export const leadCollaborators = pgTable(
  'lead_collaborators',
  {
    ...tenantColumns(),
    leadId: uuid().notNull().references(() => leads.id, { onDelete: 'cascade' }),
    userId: uuid().notNull().references(() => users.id),
    role: text().notNull().default('collaborator'),
  },
  (t) => [uniqueIndex().on(t.leadId, t.userId), index().on(t.organisationId, t.userId)],
);

export const utmTouches = pgTable(
  'utm_touches',
  {
    ...appendOnlyColumns(),
    leadId: uuid().references(() => leads.id, { onDelete: 'cascade' }),
    contactId: uuid().references(() => contacts.id),
    touch: touchKind().notNull(),
    utmSource: text(),
    utmMedium: text(),
    utmCampaign: text(),
    utmTerm: text(),
    utmContent: text(),
    gclid: text(),
    fbclid: text(),
    landingPage: text(),
    referrer: text(),
    ip: inet(),
    userAgent: text(),
    occurredAt: tstz().notNull().defaultNow(),
  },
  (t) => [index().on(t.organisationId, t.leadId), index().on(t.organisationId, t.utmCampaign)],
);

/** Every inbound enquiry, including repeats on an existing lead (Re-engaged history). */
export const leadEnquiries = pgTable(
  'lead_enquiries',
  {
    ...appendOnlyColumns(),
    leadId: uuid().references(() => leads.id, { onDelete: 'cascade' }),
    contactId: uuid().references(() => contacts.id),
    sourceId: uuid().notNull().references(() => leadSources.id),
    campaignId: uuid().references(() => campaigns.id),
    subSource: text(),
    listingId: uuid().references((): AnyPgColumn => listings.id),
    projectId: uuid().references((): AnyPgColumn => projects.id),
    externalId: text(), // portal or Meta lead id, for idempotency
    message: text(),
    rawPayload: jsonb().$type<Record<string, unknown>>(),
    isDuplicate: boolean().notNull().default(false),
    dedupeMatch: jsonb().$type<{ on: 'phone' | 'email' | 'fuzzy_name'; contactId: string; confidence: number }>(),
    receivedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.sourceId, t.externalId),
    index().on(t.organisationId, t.leadId, t.receivedAt),
    index().on(t.organisationId, t.receivedAt),
  ],
);

export const stageHistory = pgTable(
  'stage_history',
  {
    ...appendOnlyColumns(),
    leadId: uuid().notNull().references(() => leads.id, { onDelete: 'cascade' }),
    fromStageId: uuid().references(() => stages.id),
    toStageId: uuid().notNull().references(() => stages.id),
    secondsInPrevious: integer(),
    note: text(),
  },
  (t) => [index().on(t.organisationId, t.leadId, t.createdAt), index().on(t.organisationId, t.toStageId, t.createdAt)],
);

export const leadScores = pgTable(
  'lead_scores',
  {
    ...appendOnlyColumns(),
    leadId: uuid().notNull().references(() => leads.id, { onDelete: 'cascade' }),
    kind: text().notNull(), // rules | ai
    score: integer().notNull(),
    breakdown: jsonb().$type<{ factor: string; points: number; reason: string }[]>().notNull(),
    model: text(),
  },
  (t) => [index().on(t.organisationId, t.leadId, t.createdAt)],
);

export const routingRules = pgTable(
  'routing_rules',
  {
    ...tenantColumns(),
    name: text().notNull(),
    priority: integer().notNull(),
    isActive: boolean().notNull().default(true),
    // "When a lead comes from [source] for [requirement/locality/budget/project/language] during [hours]"
    conditions: jsonb()
      .$type<{
        sourceIds?: string[]; campaignIds?: string[]; intents?: string[]; microMarketIds?: string[]; projectIds?: string[];
        budgetMinPaise?: number; budgetMaxPaise?: number; languages?: string[]; isNri?: boolean;
        hours?: { days: number[]; from: string; to: string };
      }>()
      .notNull()
      .default({}),
    strategy: routingStrategy().notNull(),
    targetUserId: uuid().references(() => users.id),
    targetTeamId: uuid().references(() => teams.id),
    targetUserIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    weights: jsonb().$type<Record<string, number>>(),
    respectAvailability: boolean().notNull().default(true),
    stickiness: boolean().notNull().default(true),
    capPerUser: integer(),
    fallbackUserId: uuid().references(() => users.id),
    slaMinutes: integer(),
    escalation: jsonb()
      .$type<{ step: number; afterMinutes: number; action: 'notify_owner' | 'notify_manager' | 'reassign' | 'send_whatsapp'; targetId?: string }[]>()
      .notNull()
      .default([]),
  },
  (t) => [index().on(t.organisationId, t.isActive, t.priority)],
);

export const routingState = pgTable(
  'routing_state',
  {
    ...tenantColumns(),
    ruleId: uuid().notNull().references(() => routingRules.id, { onDelete: 'cascade' }),
    lastAssignedUserId: uuid(),
    cursor: integer().notNull().default(0),
  },
  (t) => [uniqueIndex().on(t.ruleId)],
);

export const assignmentLog = pgTable(
  'assignment_log',
  {
    ...appendOnlyColumns(),
    leadId: uuid().notNull().references(() => leads.id, { onDelete: 'cascade' }),
    ruleId: uuid().references(() => routingRules.id),
    fromUserId: uuid(),
    toUserId: uuid(),
    reason: assignmentReason().notNull(),
    note: text(),
    latencyMs: integer(), // time from enquiry to assignment
  },
  (t) => [index().on(t.organisationId, t.leadId, t.createdAt), index().on(t.organisationId, t.toUserId, t.createdAt)],
);
