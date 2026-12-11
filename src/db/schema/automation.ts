// Workflows, segments, audience sync, offline conversions, ad spend, budgets, NPS, referrals.
import { boolean, date, index, integer, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { paise, tenantColumns, tstz } from './_columns';
import { contacts } from './contacts';
import { approvalRequests, users } from './core';
import { adPlatform, approvalStatus, conversionStatus, feedbackKind, runStatus, syncStatus, workflowStatus, workflowTrigger } from './enums';
import { campaigns, leads } from './leads';

export type WorkflowGraph = {
  nodes: { id: string; kind: 'trigger' | 'wait' | 'condition' | 'branch' | 'action' | 'ai'; config: Record<string, unknown>; position: { x: number; y: number } }[];
  edges: { from: string; to: string; label?: string }[];
};

export const workflows = pgTable(
  'workflows',
  {
    ...tenantColumns(),
    name: text().notNull(),
    description: text(),
    status: workflowStatus().notNull().default('draft'),
    trigger: workflowTrigger().notNull(),
    triggerConfig: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    graph: jsonb().$type<WorkflowGraph>().notNull(),
    version: integer().notNull().default(1),
    allowAutoSend: boolean().notNull().default(false), // AI and messages need explicit opt-in
    rateLimit: jsonb().$type<{ perContactPerDay?: number; perRunMax?: number }>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.status, t.trigger)],
);

export const workflowRuns = pgTable(
  'workflow_runs',
  {
    ...tenantColumns(),
    workflowId: uuid().notNull().references(() => workflows.id, { onDelete: 'cascade' }),
    workflowVersion: integer().notNull(),
    subjectType: text().notNull(),
    subjectId: uuid().notNull(),
    status: runStatus().notNull().default('running'),
    currentNodeId: text(),
    context: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    nextWakeAt: tstz(),
    startedAt: tstz().notNull().defaultNow(),
    finishedAt: tstz(),
    error: text(),
  },
  (t) => [index().on(t.organisationId, t.workflowId, t.status), index().on(t.status, t.nextWakeAt), index().on(t.organisationId, t.subjectType, t.subjectId)],
);

export const workflowRunSteps = pgTable(
  'workflow_run_steps',
  {
    ...tenantColumns(),
    runId: uuid().notNull().references(() => workflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text().notNull(),
    status: runStatus().notNull(),
    input: jsonb().$type<Record<string, unknown>>(),
    output: jsonb().$type<Record<string, unknown>>(),
    error: text(),
    startedAt: tstz().notNull().defaultNow(),
    finishedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.runId)],
);

export const segments = pgTable(
  'segments',
  {
    ...tenantColumns(),
    name: text().notNull(),
    entity: text().notNull().default('leads'), // leads | contacts
    definition: jsonb().$type<Record<string, unknown>>().notNull(), // same filter AST as saved views
    isDynamic: boolean().notNull().default(true),
    memberCount: integer().notNull().default(0),
    lastComputedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.entity)],
);

export const segmentMembers = pgTable(
  'segment_members',
  {
    ...tenantColumns(),
    segmentId: uuid().notNull().references(() => segments.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    leadId: uuid().references(() => leads.id),
  },
  (t) => [uniqueIndex().on(t.segmentId, t.contactId)],
);

export const audienceSyncs = pgTable(
  'audience_syncs',
  {
    ...tenantColumns(),
    segmentId: uuid().notNull().references(() => segments.id, { onDelete: 'cascade' }),
    platform: adPlatform().notNull(),
    externalAudienceId: text(),
    status: syncStatus().notNull().default('pending'),
    lastSyncedAt: tstz(),
    uploadedCount: integer(),
    matchedCount: integer(),
    error: text(),
  },
  (t) => [uniqueIndex().on(t.segmentId, t.platform)],
);

/** Lead lifecycle events sent back to Meta CAPI and Google offline conversions (consent-gated). */
export const conversionEvents = pgTable(
  'conversion_events',
  {
    ...tenantColumns(),
    platform: adPlatform().notNull(),
    eventName: text().notNull(), // lead_qualified, visit_done, deal_won
    leadId: uuid().notNull().references(() => leads.id),
    dealId: uuid(),
    valuePaise: paise(),
    eventTime: tstz().notNull(),
    externalEventId: text().notNull(), // dedupe key with the pixel/browser event
    status: conversionStatus().notNull().default('pending'),
    payload: jsonb().$type<Record<string, unknown>>().notNull(), // hashed identifiers only
    sentAt: tstz(),
    error: text(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.platform, t.externalEventId), index().on(t.organisationId, t.status)],
);

export const adSpend = pgTable(
  'ad_spend',
  {
    ...tenantColumns(),
    platform: text().notNull(), // meta, google, 99acres, magicbricks, print, hoarding
    campaignId: uuid().references(() => campaigns.id),
    externalCampaignId: text(),
    date: date().notNull(),
    spendPaise: paise().notNull(),
    impressions: integer(),
    clicks: integer(),
    platformLeads: integer(),
    source: text().notNull().default('manual'), // manual | import | api
  },
  (t) => [uniqueIndex().on(t.organisationId, t.platform, t.externalCampaignId, t.date), index().on(t.organisationId, t.campaignId, t.date)],
);

export const budgetRequests = pgTable(
  'budget_requests',
  {
    ...tenantColumns(),
    campaignId: uuid().references(() => campaigns.id),
    amountPaise: paise().notNull(),
    periodStart: date().notNull(),
    periodEnd: date().notNull(),
    justification: text(),
    status: approvalStatus().notNull().default('pending'),
    approvalRequestId: uuid().references(() => approvalRequests.id),
    requestedBy: uuid().notNull().references(() => users.id),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

export const feedbackResponses = pgTable(
  'feedback_responses',
  {
    ...tenantColumns(),
    kind: feedbackKind().notNull(),
    contactId: uuid().notNull().references(() => contacts.id),
    leadId: uuid().references(() => leads.id),
    dealId: uuid(),
    visitId: uuid(),
    score: smallint(),
    answers: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    comment: text(),
    submittedAt: tstz(),
    token: text().notNull(),
  },
  (t) => [uniqueIndex().on(t.token), index().on(t.organisationId, t.kind, t.submittedAt)],
);

export const referrals = pgTable(
  'referrals',
  {
    ...tenantColumns(),
    referrerContactId: uuid().notNull().references(() => contacts.id),
    referredLeadId: uuid().references(() => leads.id),
    code: text().notNull(),
    rewardStatus: text().notNull().default('none'), // none | eligible | paid
    rewardPaise: paise(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code), index().on(t.organisationId, t.referrerContactId)],
);
