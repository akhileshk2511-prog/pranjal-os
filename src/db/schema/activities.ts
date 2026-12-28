// Polymorphic timeline, calls and calling floor, unified inbox, templates, broadcasts, tracked links.
import { sql } from 'drizzle-orm';
import {
  boolean, index, inet, integer, jsonb, numeric, pgTable, smallint, text, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { appendOnlyColumns, paise, tenantColumns, tstz } from './_columns';
import { media } from './cms';
import { contacts } from './contacts';
import { users } from './core';
import {
  activityType, broadcastStatus, callStatus, callingListKind, conversationStatus, dialerMode, direction,
  dispositionCategory, linkEvent, messageChannel, messageStatus, queueItemStatus, queueStatus, scrubStatus, sentiment,
  subjectType, telephonyProvider, templateApproval, templateCategory,
} from './enums';
import { campaigns, leads, trackingNumbers } from './leads';
import { listings } from './properties';

/**
 * One row per thing that happened. Rich detail lives in the referenced table (ref_table, ref_id);
 * denormalised lead/contact/listing/deal/lease ids make every timeline a single indexed range scan.
 */
export const activities = pgTable(
  'activities',
  {
    ...appendOnlyColumns(),
    type: activityType().notNull(),
    subjectType: subjectType().notNull(),
    subjectId: uuid().notNull(),
    leadId: uuid(),
    contactId: uuid(),
    listingId: uuid(),
    dealId: uuid(),
    leaseId: uuid(),
    actorUserId: uuid(),
    refTable: text(), // calls, messages, visits, tasks, payments, deposit_ledger_entries ...
    refId: uuid(),
    title: text().notNull(),
    body: text(),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: tstz().notNull().defaultNow(),
    isPinned: boolean().notNull().default(false),
    sharedWithPortal: boolean().notNull().default(false), // visible to owner/tenant portal
    deletedAt: tstz(), // notes can be hidden; system events cannot
  },
  (t) => [
    index().on(t.organisationId, t.leadId, t.occurredAt),
    index().on(t.organisationId, t.contactId, t.occurredAt),
    index().on(t.organisationId, t.listingId, t.occurredAt),
    index().on(t.organisationId, t.dealId, t.occurredAt),
    index().on(t.organisationId, t.leaseId, t.occurredAt),
    index().on(t.organisationId, t.subjectType, t.subjectId, t.occurredAt),
    index().on(t.organisationId, t.type, t.occurredAt),
    index().on(t.organisationId, t.actorUserId, t.occurredAt),
  ],
);

export const dispositions = pgTable(
  'dispositions',
  {
    ...tenantColumns(),
    key: text().notNull(),
    label: text().notNull(),
    category: dispositionCategory().notNull(),
    hotkey: text(), // 1..9 on the call screen
    requiresFollowUp: boolean().notNull().default(false),
    endsQueueItem: boolean().notNull().default(true),
    retryAfterMinutes: integer(),
    position: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key)],
);

export const callScripts = pgTable(
  'call_scripts',
  {
    ...tenantColumns(),
    name: text().notNull(),
    campaignId: uuid().references(() => campaigns.id),
    version: integer().notNull().default(1),
    content: jsonb()
      .$type<{ sections: { title: string; body: string }[]; objections: { trigger: string; reply: string }[]; quickFields: string[] }>()
      .notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.campaignId)],
);

export const callQueues = pgTable(
  'call_queues',
  {
    ...tenantColumns(),
    name: text().notNull(),
    campaignId: uuid().references(() => campaigns.id),
    mode: dialerMode().notNull().default('preview'),
    listKind: callingListKind().notNull(), // TRAI: enquired vs cold
    uses140Series: boolean().notNull().default(false),
    callerIdNumber: text(),
    dndScrub: scrubStatus().notNull().default('pending'),
    scriptId: uuid().references(() => callScripts.id),
    retryRules: jsonb().$type<{ maxAttempts: number; byDisposition: Record<string, number> }>().notNull().default({ maxAttempts: 3, byDisposition: {} }),
    callingHours: jsonb().$type<{ from: string; to: string; days: number[] }>().notNull().default({ from: '09:00', to: '21:00', days: [1, 2, 3, 4, 5, 6] }),
    status: queueStatus().notNull().default('draft'),
    filterDefinition: jsonb().$type<Record<string, unknown>>(), // when built from a saved filter
    stats: jsonb().$type<{ total?: number; done?: number; connects?: number }>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

export const callQueueMembers = pgTable(
  'call_queue_members',
  {
    ...tenantColumns(),
    queueId: uuid().notNull().references(() => callQueues.id, { onDelete: 'cascade' }),
    userId: uuid().notNull().references(() => users.id),
    dailyTarget: integer(),
  },
  (t) => [uniqueIndex().on(t.queueId, t.userId)],
);

export const callQueueItems = pgTable(
  'call_queue_items',
  {
    ...tenantColumns(),
    queueId: uuid().notNull().references(() => callQueues.id, { onDelete: 'cascade' }),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().references(() => contacts.id),
    phone: text().notNull(),
    status: queueItemStatus().notNull().default('pending'),
    priority: integer().notNull().default(0),
    attempts: smallint().notNull().default(0),
    assignedUserId: uuid().references(() => users.id),
    lockedBy: uuid(), // caller currently previewing (prevents double dial)
    lockedAt: tstz(),
    lastAttemptAt: tstz(),
    nextAttemptAt: tstz(),
    lastDispositionId: uuid().references(() => dispositions.id),
  },
  (t) => [
    index().on(t.organisationId, t.queueId, t.status, t.priority, t.nextAttemptAt),
    index().on(t.organisationId, t.assignedUserId, t.status),
  ],
);

export const calls = pgTable(
  'calls',
  {
    ...tenantColumns(),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().references(() => contacts.id),
    userId: uuid().references(() => users.id),
    direction: direction().notNull(),
    status: callStatus().notNull().default('queued'),
    provider: telephonyProvider().notNull().default('mock'),
    providerCallId: text(),
    fromNumber: text(),
    toNumber: text(),
    masked: boolean().notNull().default(true),
    trackingNumberId: uuid().references(() => trackingNumbers.id),
    queueId: uuid().references(() => callQueues.id),
    queueItemId: uuid().references(() => callQueueItems.id),
    isInstaCall: boolean().notNull().default(false),
    isExternalLog: boolean().notNull().default(false), // manual "log external call"
    startedAt: tstz(),
    answeredAt: tstz(),
    endedAt: tstz(),
    durationSeconds: integer(),
    talkSeconds: integer(),
    dispositionId: uuid().references(() => dispositions.id),
    notes: text(),
    nextStep: text(),
    followUpAt: tstz(),
    costPaise: paise(),
  },
  (t) => [
    uniqueIndex().on(t.provider, t.providerCallId),
    index().on(t.organisationId, t.userId, t.startedAt),
    index().on(t.organisationId, t.leadId, t.startedAt),
    index().on(t.organisationId, t.status, t.startedAt),
    index().on(t.organisationId, t.queueId),
  ],
);

export const callRecordings = pgTable(
  'call_recordings',
  {
    ...tenantColumns(),
    callId: uuid().notNull().references(() => calls.id, { onDelete: 'cascade' }),
    mediaId: uuid().references(() => media.id),
    providerUrl: text(),
    durationSeconds: integer(),
    transcriptionStatus: text().notNull().default('pending'),
  },
  (t) => [index().on(t.organisationId, t.callId)],
);

export const transcripts = pgTable(
  'transcripts',
  {
    ...tenantColumns(),
    callId: uuid().notNull().references(() => calls.id, { onDelete: 'cascade' }),
    recordingId: uuid().references(() => callRecordings.id),
    language: text(),
    text: text().notNull(),
    segments: jsonb().$type<{ speaker: 'agent' | 'client'; start: number; end: number; text: string }[]>().notNull().default([]),
    summary: text(),
    sentiment: sentiment(),
    talkListenRatio: numeric({ precision: 5, scale: 2, mode: 'number' }),
    keywords: text().array().notNull().default(sql`'{}'::text[]`),
    extractedRequirement: jsonb().$type<Record<string, unknown>>(),
    model: text(),
  },
  (t) => [uniqueIndex().on(t.callId)],
);

export const qaScorecards = pgTable(
  'qa_scorecards',
  {
    ...tenantColumns(),
    callId: uuid().notNull().references(() => calls.id, { onDelete: 'cascade' }),
    reviewerId: uuid().references(() => users.id), // null = AI
    scores: jsonb().$type<{ criterion: string; score: number; max: number; note?: string }[]>().notNull(),
    total: integer().notNull(),
    comments: text(),
  },
  (t) => [index().on(t.organisationId, t.callId)],
);

export const conversations = pgTable(
  'conversations',
  {
    ...tenantColumns(),
    channel: messageChannel().notNull(),
    contactId: uuid().references(() => contacts.id),
    leadId: uuid().references(() => leads.id),
    assignedUserId: uuid().references(() => users.id),
    status: conversationStatus().notNull().default('open'),
    provider: text().notNull().default('mock'),
    externalThreadId: text(),
    channelAddress: text(), // the contact's phone, email or IG handle
    displayName: text(), // the sender's own profile name, shown until they are a contact
    lastMessageAt: tstz(),
    lastInboundAt: tstz(), // WhatsApp 24 hour window
    lastMessagePreview: text(),
    unreadCount: integer().notNull().default(0),
    snoozedUntil: tstz(),
    botPausedAt: tstz(), // set when the WhatsApp bot hands over to a person; null lets it answer
  },
  (t) => [
    index().on(t.organisationId, t.assignedUserId, t.status, t.lastMessageAt),
    index().on(t.organisationId, t.status, t.lastMessageAt),
    index().on(t.organisationId, t.contactId),
    uniqueIndex().on(t.organisationId, t.channel, t.channelAddress),
  ],
);

export const messageTemplates = pgTable(
  'message_templates',
  {
    ...tenantColumns(),
    channel: messageChannel().notNull(),
    name: text().notNull(),
    category: templateCategory().notNull(),
    language: text().notNull().default('en'),
    header: jsonb().$type<{ kind: 'text' | 'image' | 'document' | 'video'; text?: string; mediaId?: string }>(),
    subject: text(), // email
    body: text().notNull(),
    html: text(), // email
    variables: jsonb().$type<{ key: string; field: string; fallback: string }[]>().notNull().default([]),
    footer: text(),
    buttons: jsonb().$type<{ kind: 'quick_reply' | 'url' | 'call'; label: string; value?: string }[]>().notNull().default([]),
    approval: templateApproval().notNull().default('draft'),
    providerTemplateId: text(),
    dltTemplateId: text(), // SMS DLT
    senderId: text(), // SMS header
    rejectionReason: text(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.channel, t.name, t.language).where(sql`deleted_at is null`)],
);

export const cannedReplies = pgTable(
  'canned_replies',
  {
    ...tenantColumns(),
    title: text().notNull(),
    shortcut: text(),
    body: text().notNull(),
    channel: messageChannel(),
  },
  (t) => [index().on(t.organisationId, t.shortcut)],
);

export const broadcasts = pgTable(
  'broadcasts',
  {
    ...tenantColumns(),
    name: text().notNull(),
    channel: messageChannel().notNull(),
    templateId: uuid().references(() => messageTemplates.id),
    segmentId: uuid(), // segments.id
    status: broadcastStatus().notNull().default('draft'),
    scheduledAt: tstz(),
    startedAt: tstz(),
    completedAt: tstz(),
    throttlePerMinute: integer().notNull().default(60),
    stats: jsonb().$type<{ total?: number; sent?: number; delivered?: number; read?: number; failed?: number; optedOut?: number }>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.status, t.scheduledAt)],
);

export const emailCampaigns = pgTable(
  'email_campaigns',
  {
    ...tenantColumns(),
    name: text().notNull(),
    subject: text().notNull(),
    fromName: text().notNull(),
    segmentId: uuid(),
    templateId: uuid().references(() => messageTemplates.id),
    design: jsonb().$type<Record<string, unknown>>(),
    status: broadcastStatus().notNull().default('draft'),
    scheduledAt: tstz(),
    stats: jsonb().$type<{ sent?: number; opened?: number; clicked?: number; bounced?: number; unsubscribed?: number }>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

/** Short links for listing shares; opens and photo views flow back to the lead timeline. */
export const trackedLinks = pgTable(
  'tracked_links',
  {
    ...tenantColumns(),
    code: text().notNull(),
    targetUrl: text().notNull(),
    listingId: uuid().references(() => listings.id),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().references(() => contacts.id),
    messageId: uuid(),
    sharedBy: uuid().references(() => users.id),
    channel: messageChannel(),
    openCount: integer().notNull().default(0),
    firstOpenedAt: tstz(),
    lastOpenedAt: tstz(),
  },
  (t) => [uniqueIndex().on(t.code), index().on(t.organisationId, t.leadId), index().on(t.organisationId, t.listingId)],
);

export const trackedLinkEvents = pgTable(
  'tracked_link_events',
  {
    ...appendOnlyColumns(),
    linkId: uuid().notNull().references(() => trackedLinks.id, { onDelete: 'cascade' }),
    event: linkEvent().notNull(),
    meta: jsonb().$type<{ photoIndex?: number; secondsViewed?: number }>(),
    ipHash: text(),
    userAgent: text(),
    occurredAt: tstz().notNull().defaultNow(),
  },
  (t) => [index().on(t.organisationId, t.linkId, t.occurredAt)],
);

export const messages = pgTable(
  'messages',
  {
    ...tenantColumns(),
    conversationId: uuid().notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    channel: messageChannel().notNull(),
    direction: direction().notNull(),
    contactId: uuid().references(() => contacts.id),
    leadId: uuid().references(() => leads.id),
    senderUserId: uuid().references(() => users.id),
    templateId: uuid().references(() => messageTemplates.id),
    broadcastId: uuid().references(() => broadcasts.id),
    trackedLinkId: uuid().references(() => trackedLinks.id),
    body: text(),
    /** mediaId: our storage key. waMediaId: WhatsApp's id, until the file has been fetched. */
    media: jsonb().$type<{ mediaId?: string; waMediaId?: string; failed?: boolean; url?: string; mime?: string; caption?: string; filename?: string }[]>().notNull().default([]),
    /** The message this one quotes. */
    replyToId: uuid(),
    /** Emoji on this message, one from the customer and one from us. */
    reactions: jsonb().$type<{ customer?: string; us?: string }>().notNull().default({}),
    /** WhatsApp reply buttons or list menu sent with the message. */
    interactive: jsonb().$type<{ button?: string; options: { id: string; title: string; description?: string }[] }>(),
    isInternalNote: boolean().notNull().default(false),
    isAiDraft: boolean().notNull().default(false),
    status: messageStatus().notNull().default('queued'),
    provider: text().notNull().default('mock'),
    providerMessageId: text(),
    error: text(),
    sentAt: tstz(),
    deliveredAt: tstz(),
    readAt: tstz(),
    ip: inet(),
  },
  (t) => [
    index().on(t.organisationId, t.conversationId, t.createdAt),
    index().on(t.organisationId, t.leadId, t.createdAt),
    uniqueIndex().on(t.provider, t.providerMessageId),
    index().on(t.organisationId, t.broadcastId),
  ],
);

export const broadcastRecipients = pgTable(
  'broadcast_recipients',
  {
    ...tenantColumns(),
    broadcastId: uuid().notNull().references(() => broadcasts.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id),
    leadId: uuid().references(() => leads.id),
    messageId: uuid().references(() => messages.id),
    status: messageStatus().notNull().default('queued'),
    skippedReason: text(), // opted_out, dnd, no_consent, invalid
  },
  (t) => [uniqueIndex().on(t.broadcastId, t.contactId), index().on(t.organisationId, t.broadcastId, t.status)],
);
