// Co-brokers and channel partners.
import { date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid, boolean } from 'drizzle-orm/pg-core';
import { tenantColumns, tstz } from './_columns';
import { contacts } from './contacts';
import { users } from './core';
import { partnerKind, partnerStatus, registrationOutcome, shareVisibility } from './enums';
import { leads } from './leads';
import { listings, projects } from './properties';

export const partners = pgTable(
  'partners',
  {
    ...tenantColumns(),
    kind: partnerKind().notNull(),
    contactId: uuid().notNull().references(() => contacts.id),
    firmName: text().notNull(),
    reraNumber: text(),
    panMasked: text(),
    panHash: text(),
    gstin: text(),
    bankAccountMasked: text(),
    bankAccountEncrypted: text(),
    ifsc: text(),
    status: partnerStatus().notNull().default('invited'),
    tier: text(),
    managerUserId: uuid().references(() => users.id),
    onboardedAt: tstz(),
    portalEnabled: boolean().notNull().default(false),
    points: integer().notNull().default(0), // leaderboard
    notes: text(),
  },
  (t) => [index().on(t.organisationId, t.kind, t.status), uniqueIndex().on(t.organisationId, t.contactId)],
);

export const partnerRegistrations = pgTable(
  'partner_registrations',
  {
    ...tenantColumns(),
    partnerId: uuid().notNull().references(() => partners.id),
    leadId: uuid().references(() => leads.id),
    contactId: uuid().notNull().references(() => contacts.id),
    projectId: uuid().references(() => projects.id),
    listingId: uuid().references(() => listings.id),
    outcome: registrationOutcome().notNull().default('submitted'),
    protectionUntil: tstz(),
    decidedBy: uuid().references(() => users.id),
    decidedAt: tstz(),
    note: text(),
  },
  (t) => [index().on(t.organisationId, t.partnerId, t.outcome), index().on(t.organisationId, t.contactId)],
);

export const partnerListingShares = pgTable(
  'partner_listing_shares',
  {
    ...tenantColumns(),
    listingId: uuid().notNull().references(() => listings.id, { onDelete: 'cascade' }),
    partnerId: uuid().references(() => partners.id), // null with visibility=network
    visibility: shareVisibility().notNull(),
    splitPercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
    hideOwnerDetails: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.listingId), index().on(t.organisationId, t.partnerId)],
);

export const partnerBrokerageSlabs = pgTable(
  'partner_brokerage_slabs',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id),
    name: text().notNull(),
    slabs: jsonb().$type<{ fromUnits: number; toUnits?: number; percent: number }[]>().notNull(),
    validFrom: date(),
    validTo: date(),
  },
  (t) => [index().on(t.organisationId, t.projectId)],
);
