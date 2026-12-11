// Notifications, outbound/inbound webhooks, integration accounts, sync logs, raw inbound events, AI outputs, saved views.
import { boolean, index, integer, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { appendOnlyColumns, paise, tenantColumns, tstz } from './_columns';
import { users } from './core';
import {
  aiOutputKind, aiOutputStatus, deliveryStatus, inboundStatus, integrationDomain, integrationStatus, reminderChannel,
  subjectType, syncStatus,
} from './enums';
import { campaigns, leadSources } from './leads';

export const notifications = pgTable(
  'notifications',
  {
    ...tenantColumns(),
    userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(), // lead_assigned, sla_breach, mention, visit_reminder, approval_needed ...
    title: text().notNull(),
    body: text(),
    entityType: text(),
    entityId: uuid(),
    url: text(),
    readAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.userId, t.readAt, t.createdAt)],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    ...tenantColumns(),
    userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(),
    channels: reminderChannel().array().notNull(),
    quietHours: jsonb().$type<{ from: string; to: string }>(),
  },
  (t) => [uniqueIndex().on(t.userId, t.type)],
);

/** Personal and shared list views (Table/Board/Map/Calendar) with filters and columns. */
export const savedViews = pgTable(
  'saved_views',
  {
    ...tenantColumns(),
    module: text().notNull(), // leads, listings, tasks ...
    name: text().notNull(),
    ownerUserId: uuid().references(() => users.id),
    isShared: boolean().notNull().default(false),
    isTeamDefault: boolean().notNull().default(false),
    layout: text().notNull().default('table'), // table | board | map | calendar
    definition: jsonb().$type<{ filters: Record<string, unknown>; sort?: { field: string; dir: 'asc' | 'desc' }[]; columns?: string[]; groupBy?: string }>().notNull(),
    position: smallint().notNull().default(0),
  },
  (t) => [index().on(t.organisationId, t.module, t.ownerUserId)],
);

export const webhooks = pgTable(
  'webhooks',
  {
    ...tenantColumns(),
    name: text().notNull(),
    url: text().notNull(),
    secretEncrypted: text().notNull(),
    events: text().array().notNull(), // lead.created, lead.stage_changed, visit.completed ...
    isActive: boolean().notNull().default(true),
    failureCount: integer().notNull().default(0),
    lastSuccessAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.isActive)],
);

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    ...appendOnlyColumns(),
    webhookId: uuid().notNull().references(() => webhooks.id, { onDelete: 'cascade' }),
    event: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    responseCode: smallint(),
    attempts: smallint().notNull().default(0),
    nextRetryAt: tstz(),
    deliveredAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.webhookId, t.createdAt), index().on(t.status, t.nextRetryAt)],
);

export const integrationAccounts = pgTable(
  'integration_accounts',
  {
    ...tenantColumns(),
    domain: integrationDomain().notNull(),
    provider: text().notNull(), // mock, exotel, meta_cloud, gupshup, msg91, resend, digio, razorpay, anthropic ...
    userId: uuid().references(() => users.id), // per-user accounts (Google Calendar)
    name: text().notNull(),
    status: integrationStatus().notNull().default('connected'),
    isLive: boolean().notNull().default(false), // real calls only when true AND LIVE_MODE=true
    credentialsEncrypted: text(),
    config: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    connectedAt: tstz(),
    lastSyncAt: tstz(),
    error: text(),
  },
  (t) => [index().on(t.organisationId, t.domain), uniqueIndex().on(t.organisationId, t.domain, t.provider, t.userId)],
);

/** Inbound webhook builder: per-org endpoints with field mapping (/api/hooks/[slug]). */
export const inboundEndpoints = pgTable(
  'inbound_endpoints',
  {
    ...tenantColumns(),
    slug: text().notNull(),
    name: text().notNull(),
    kind: text().notNull(), // portal_webhook, generic, meta, google_lead_form, whatsapp, telephony
    provider: text(),
    sourceId: uuid().references(() => leadSources.id),
    campaignId: uuid().references(() => campaigns.id),
    mapping: jsonb().$type<Record<string, string>>().notNull().default({}),
    secretEncrypted: text(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.slug)],
);

/** Raw inbound events from portals, Meta, Google, telephony, WhatsApp, email parser. Replayable. */
export const inboundEvents = pgTable(
  'inbound_events',
  {
    ...appendOnlyColumns(),
    endpointId: uuid().references(() => inboundEndpoints.id),
    domain: integrationDomain().notNull(),
    provider: text().notNull(),
    eventType: text().notNull(),
    idempotencyKey: text(),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    status: inboundStatus().notNull().default('received'),
    error: text(),
    resultRef: jsonb().$type<{ table: string; id: string }[]>(),
    isSimulated: boolean().notNull().default(false), // fired from the Integrations Playground
    processedAt: tstz(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.provider, t.idempotencyKey),
    index().on(t.organisationId, t.status, t.createdAt),
    index().on(t.organisationId, t.domain, t.createdAt),
  ],
);

export const syncLogs = pgTable(
  'sync_logs',
  {
    ...appendOnlyColumns(),
    integrationAccountId: uuid().references(() => integrationAccounts.id, { onDelete: 'cascade' }),
    kind: text().notNull(), // meta_historical_pull, portal_export, audience_sync, calendar_sync, import
    status: syncStatus().notNull(),
    records: integer(),
    error: text(),
    startedAt: tstz().notNull().defaultNow(),
    finishedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.integrationAccountId, t.startedAt)],
);

/** Bulk import jobs (CSV/XLSX) with column mapping preview and per-row errors. */
export const imports = pgTable(
  'imports',
  {
    ...tenantColumns(),
    entity: text().notNull(),
    fileMediaId: uuid(),
    mapping: jsonb().$type<Record<string, string>>().notNull().default({}),
    status: syncStatus().notNull().default('pending'),
    totalRows: integer(),
    processedRows: integer().notNull().default(0),
    createdRows: integer().notNull().default(0),
    updatedRows: integer().notNull().default(0),
    errorRows: jsonb().$type<{ row: number; error: string }[]>().notNull().default([]),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

/** Every AI output with the fields it used, so the UI can show sources and humans can accept or edit. */
export const aiOutputs = pgTable(
  'ai_outputs',
  {
    ...tenantColumns(),
    kind: aiOutputKind().notNull(),
    subjectType: subjectType(),
    subjectId: uuid(),
    provider: text().notNull(), // mock | anthropic | openai | gemini
    model: text().notNull(),
    inputRefs: jsonb().$type<{ table: string; id: string; fields: string[] }[]>().notNull().default([]),
    output: jsonb().$type<Record<string, unknown>>().notNull(),
    status: aiOutputStatus().notNull().default('draft'),
    acceptedBy: uuid().references(() => users.id),
    tokensIn: integer(),
    tokensOut: integer(),
    costPaise: paise(),
    latencyMs: integer(),
  },
  (t) => [index().on(t.organisationId, t.subjectType, t.subjectId, t.kind), index().on(t.organisationId, t.kind, t.createdAt)],
);
