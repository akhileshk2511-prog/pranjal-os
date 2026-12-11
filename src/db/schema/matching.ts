// Matching engine output, saved searches and alerts.
import { index, integer, jsonb, pgTable, text, uniqueIndex, uuid, boolean } from 'drizzle-orm/pg-core';
import { tenantColumns, tstz } from './_columns';
import { contacts } from './contacts';
import { users } from './core';
import { alertFrequency, deliveryStatus, matchBand, matchStatus, messageChannel } from './enums';
import { leads } from './leads';
import { listings, units } from './properties';

export type MatchReason = { code: string; label: string; delta: number; kind: 'plus' | 'minus' };

/** Materialised listing x lead match. Recomputed by a job when either side changes. */
export const matches = pgTable(
  'matches',
  {
    ...tenantColumns(),
    listingId: uuid().references(() => listings.id, { onDelete: 'cascade' }),
    unitId: uuid().references(() => units.id, { onDelete: 'cascade' }),
    leadId: uuid().notNull().references(() => leads.id, { onDelete: 'cascade' }),
    score: integer().notNull(), // 0..100
    band: matchBand().notNull(),
    reasons: jsonb().$type<MatchReason[]>().notNull().default([]), // "₹5L over budget", "2 km from preferred area"
    algorithmVersion: integer().notNull().default(1),
    status: matchStatus().notNull().default('new'),
    sharedAt: tstz(),
    sharedBy: uuid().references(() => users.id),
    computedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.listingId, t.leadId),
    index().on(t.organisationId, t.leadId, t.score),
    index().on(t.organisationId, t.listingId, t.score),
  ],
);

export const savedSearches = pgTable(
  'saved_searches',
  {
    ...tenantColumns(),
    contactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    leadId: uuid().references(() => leads.id),
    name: text(),
    criteria: jsonb().$type<Record<string, unknown>>().notNull(), // same shape as public search params
    channels: messageChannel().array().notNull(),
    frequency: alertFrequency().notNull().default('instant'),
    isActive: boolean().notNull().default(true),
    createdVia: text().notNull().default('website'), // website | crm | portal
    unsubscribeToken: text().notNull(),
    lastRunAt: tstz(),
    matchesSent: integer().notNull().default(0),
  },
  (t) => [index().on(t.organisationId, t.isActive), uniqueIndex().on(t.unsubscribeToken)],
);

export const alerts = pgTable(
  'alerts',
  {
    ...tenantColumns(),
    savedSearchId: uuid().references(() => savedSearches.id, { onDelete: 'cascade' }),
    leadId: uuid().references(() => leads.id),
    listingId: uuid().notNull().references(() => listings.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id),
    channel: messageChannel().notNull(),
    status: deliveryStatus().notNull().default('pending'),
    messageId: uuid(),
    sentAt: tstz(),
  },
  (t) => [uniqueIndex().on(t.savedSearchId, t.listingId), index().on(t.organisationId, t.status)],
);
