// Tasks, reminders, site visits, routes, visit feedback, walk-in desk.
import { sql } from 'drizzle-orm';
import { boolean, date, index, integer, jsonb, numeric, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { tenantColumns, tstz } from './_columns';
import { media } from './cms';
import { contacts } from './contacts';
import { branches, users } from './core';
import {
  bookedVia, budgetReaction, deliveryStatus, priority, reminderChannel, taskStatus, taskType, visitStatus,
  visitType, walkInMode,
} from './enums';
import { leads } from './leads';
import { listings, projects, units } from './properties';

export const tasks = pgTable(
  'tasks',
  {
    ...tenantColumns(),
    type: taskType().notNull(),
    title: text().notNull(),
    description: text(),
    assigneeId: uuid().notNull().references(() => users.id),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().references(() => contacts.id),
    listingId: uuid().references(() => listings.id),
    dealId: uuid(),
    leaseId: uuid(),
    dueAt: tstz(),
    remindAt: tstz(),
    priority: priority().notNull().default('normal'),
    status: taskStatus().notNull().default('open'),
    completedAt: tstz(),
    outcome: text(),
    recurrenceRule: text(), // RFC 5545 RRULE
    parentTaskId: uuid(),
    source: text(), // manual, missed_call, workflow, sla, visit_followup
  },
  (t) => [
    index().on(t.organisationId, t.assigneeId, t.status, t.dueAt),
    index().on(t.organisationId, t.leadId),
    index('tasks_overdue_idx').on(t.organisationId, t.dueAt).where(sql`status = 'open' and deleted_at is null`),
  ],
);

export const reminders = pgTable(
  'reminders',
  {
    ...tenantColumns(),
    entityType: text().notNull(), // task | visit | lease | demand | digest
    entityId: uuid().notNull(),
    userId: uuid().references(() => users.id),
    contactId: uuid().references(() => contacts.id),
    channel: reminderChannel().notNull(),
    sendAt: tstz().notNull(),
    sentAt: tstz(),
    status: deliveryStatus().notNull().default('pending'),
    jobId: text(), // pg-boss job id
  },
  (t) => [index().on(t.status, t.sendAt), index().on(t.organisationId, t.entityType, t.entityId)],
);

export const routes = pgTable(
  'routes',
  {
    ...tenantColumns(),
    agentUserId: uuid().notNull().references(() => users.id),
    date: date().notNull(),
    name: text(),
    stops: jsonb().$type<{ visitId: string; order: number; etaMinutes?: number; distanceM?: number }[]>().notNull().default([]),
    totalDistanceM: integer(),
    totalDurationS: integer(),
  },
  (t) => [index().on(t.organisationId, t.agentUserId, t.date)],
);

export const visits = pgTable(
  'visits',
  {
    ...tenantColumns(),
    code: text().notNull(),
    type: visitType().notNull().default('site_visit'),
    status: visitStatus().notNull().default('scheduled'),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().notNull().references(() => contacts.id),
    agentUserId: uuid().notNull().references(() => users.id),
    projectId: uuid().references(() => projects.id),
    routeId: uuid().references(() => routes.id),
    scheduledStart: tstz().notNull(),
    scheduledEnd: tstz().notNull(),
    meetingPoint: text(),
    keyPickupNote: text(),
    ownerAvailabilityConfirmed: boolean().notNull().default(false),
    invitees: jsonb().$type<{ name: string; phone?: string; role?: string }[]>().notNull().default([]),
    bookedVia: bookedVia().notNull().default('crm'),
    rescheduleToken: text(),
    confirmedAt: tstz(),
    checkInAt: tstz(),
    checkInLat: numeric({ precision: 9, scale: 6, mode: 'number' }),
    checkInLng: numeric({ precision: 9, scale: 6, mode: 'number' }),
    checkInDistanceM: integer(),
    checkInPhotoMediaId: uuid().references(() => media.id),
    checkOutAt: tstz(),
    revisitNumber: smallint().notNull().default(1),
    cancelReason: text(),
    clientDeviceId: text(), // offline-created visits: idempotency key from PWA queue
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    index().on(t.organisationId, t.agentUserId, t.scheduledStart),
    index().on(t.organisationId, t.leadId),
    index().on(t.organisationId, t.status, t.scheduledStart),
    uniqueIndex().on(t.rescheduleToken),
    uniqueIndex().on(t.organisationId, t.clientDeviceId),
  ],
);

export const visitListings = pgTable(
  'visit_listings',
  {
    ...tenantColumns(),
    visitId: uuid().notNull().references(() => visits.id, { onDelete: 'cascade' }),
    listingId: uuid().references(() => listings.id),
    unitId: uuid().references(() => units.id),
    sequence: smallint().notNull().default(1),
    status: text().notNull().default('planned'), // planned, shown, skipped
    eta: tstz(),
  },
  (t) => [index().on(t.organisationId, t.visitId), index().on(t.organisationId, t.listingId)],
);

export const visitFeedback = pgTable(
  'visit_feedback',
  {
    ...tenantColumns(),
    visitId: uuid().notNull().references(() => visits.id, { onDelete: 'cascade' }),
    listingId: uuid().references(() => listings.id),
    submittedBy: text().notNull(), // agent | client | owner
    interestLevel: smallint(), // 1..5
    liked: text(),
    disliked: text(),
    budgetReaction: budgetReaction(),
    nextStep: text(),
    closeProbability: smallint(),
    rating: smallint(),
    comments: text(),
    sharedWithOwner: boolean().notNull().default(false),
  },
  (t) => [index().on(t.organisationId, t.visitId), index().on(t.organisationId, t.listingId)],
);

export const walkIns = pgTable(
  'walk_ins',
  {
    ...tenantColumns(),
    branchId: uuid().references(() => branches.id),
    mode: walkInMode().notNull(),
    name: text().notNull(),
    phone: text().notNull(),
    otpVerified: boolean().notNull().default(false),
    requirement: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    contactId: uuid().references(() => contacts.id),
    leadId: uuid().references(() => leads.id),
    assignedUserId: uuid().references(() => users.id),
    checkedInAt: tstz().notNull().defaultNow(),
    assignedAt: tstz(),
    attendedAt: tstz(),
    leftAt: tstz(),
    matchedListingIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    whatsappSentAt: tstz(),
    consentGiven: boolean().notNull().default(false),
  },
  (t) => [index().on(t.organisationId, t.branchId, t.checkedInAt)],
);

