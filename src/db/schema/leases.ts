// Rental and lease lifecycle: leases, parties, rent schedule, deposit ledger, maintenance, key register, inspections.
import { sql } from 'drizzle-orm';
import { boolean, check, date, index, jsonb, numeric, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { appendOnlyColumns, paise, tenantColumns, tstz } from './_columns';
import { media } from './cms';
import { contacts } from './contacts';
import { users } from './core';
import {
  agreementType, depositAccount, depositEvent, inspectionKind, keyAction, keyHolderType, keyStatus, leasePartyRole,
  leaseStatus, ledgerSide, maintenanceStatus, policeVerification, priority, registrationStatus, renewalStatus,
  scheduleStatus,
} from './enums';
import { listings, properties } from './properties';
import { visits } from './tasks';

export const leases = pgTable(
  'leases',
  {
    ...tenantColumns(),
    code: text().notNull(), // LS-1042
    propertyId: uuid().notNull().references(() => properties.id),
    listingId: uuid().references(() => listings.id),
    dealId: uuid(), // deals.id
    agentUserId: uuid().references(() => users.id),
    agreementType: agreementType().notNull().default('leave_and_licence'),
    status: leaseStatus().notNull().default('draft'),
    startDate: date().notNull(),
    endDate: date().notNull(),
    lockInMonths: smallint(),
    noticePeriodDays: smallint().notNull().default(30),
    rentPaiseMonthly: paise().notNull(),
    escalationPercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
    escalationEveryMonths: smallint(),
    depositPaise: paise().notNull(),
    maintenanceBy: text().notNull().default('owner'), // owner | tenant
    rentDueDay: smallint().notNull().default(5),
    registrationStatus: registrationStatus().notNull().default('not_started'),
    registrationNumber: text(),
    registeredAt: tstz(),
    policeVerification: policeVerification().notNull().default('not_started'),
    policeVerificationRef: text(),
    agreementMediaId: uuid().references(() => media.id),
    renewalStatus: renewalStatus().notNull().default('not_due'),
    renewedFromLeaseId: uuid(),
    brokeragePaise: paise(),
    notes: text(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    index().on(t.organisationId, t.status, t.endDate),
    index().on(t.organisationId, t.renewalStatus, t.endDate),
    index().on(t.organisationId, t.propertyId),
  ],
);

export const leaseParties = pgTable(
  'lease_parties',
  {
    ...tenantColumns(),
    leaseId: uuid().notNull().references(() => leases.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id),
    role: leasePartyRole().notNull(),
    isPrimary: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.leaseId, t.contactId, t.role), index().on(t.organisationId, t.contactId)],
);

export const rentSchedules = pgTable(
  'rent_schedules',
  {
    ...tenantColumns(),
    leaseId: uuid().notNull().references(() => leases.id, { onDelete: 'cascade' }),
    periodStart: date().notNull(),
    periodEnd: date().notNull(),
    dueDate: date().notNull(),
    amountPaise: paise().notNull(),
    paidPaise: paise().notNull().default(0),
    status: scheduleStatus().notNull().default('upcoming'),
    paymentId: uuid(),
  },
  (t) => [uniqueIndex().on(t.leaseId, t.periodStart), index().on(t.organisationId, t.status, t.dueDate)],
);

/**
 * Double-entry deposit ledger. Every event writes two or more rows sharing entry_group_id; debits must
 * equal credits (enforced by a deferred constraint trigger in migration 0003_guards.sql).
 * Rows are immutable: corrections are new 'adjustment' groups.
 */
export const depositLedgerEntries = pgTable(
  'deposit_ledger_entries',
  {
    ...appendOnlyColumns(),
    leaseId: uuid().notNull().references(() => leases.id),
    entryGroupId: uuid().notNull(),
    event: depositEvent().notNull(),
    account: depositAccount().notNull(),
    side: ledgerSide().notNull(),
    amountPaise: paise().notNull(),
    occurredAt: tstz().notNull(),
    reference: text(), // UTR, cheque number
    proofMediaId: uuid().references(() => media.id),
    note: text(),
    sharedWithTenantAt: tstz(),
    sharedWithLandlordAt: tstz(),
    acknowledgedByTenantAt: tstz(),
    acknowledgedByLandlordAt: tstz(),
  },
  (t) => [
    index().on(t.organisationId, t.leaseId, t.occurredAt),
    index().on(t.entryGroupId),
    check('deposit_amount_positive', sql`amount_paise > 0`),
  ],
);

export const maintenanceRequests = pgTable(
  'maintenance_requests',
  {
    ...tenantColumns(),
    leaseId: uuid().references(() => leases.id),
    propertyId: uuid().notNull().references(() => properties.id),
    raisedByContactId: uuid().references(() => contacts.id),
    title: text().notNull(),
    description: text(),
    category: text(), // plumbing, electrical, appliance, pest, other
    priority: priority().notNull().default('normal'),
    status: maintenanceStatus().notNull().default('open'),
    assignedUserId: uuid().references(() => users.id),
    vendorContactId: uuid().references(() => contacts.id),
    estimatePaise: paise(),
    ownerApprovedAt: tstz(),
    resolvedAt: tstz(),
    mediaIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    // M9-B (migration 0005_m9b_maintenance): portal visibility and the final bill.
    visibleToTenant: boolean().notNull().default(true),
    visibleToLandlord: boolean().notNull().default(true),
    actualCostPaise: paise(),
    costBorneBy: text(), // owner | tenant | agency
  },
  (t) => [index().on(t.organisationId, t.status), index().on(t.organisationId, t.propertyId)],
);

export const propertyKeys = pgTable(
  'property_keys',
  {
    ...tenantColumns(),
    propertyId: uuid().notNull().references(() => properties.id),
    label: text().notNull(), // "Main door + 2 bedroom keys", tag number
    tagNumber: text(),
    copies: smallint().notNull().default(1),
    status: keyStatus().notNull().default('in_office'),
    holderType: keyHolderType().notNull().default('office'),
    holderUserId: uuid().references(() => users.id),
    holderContactId: uuid().references(() => contacts.id),
    location: text(), // key cabinet slot
    dueBackAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.propertyId), index().on(t.organisationId, t.status), uniqueIndex().on(t.organisationId, t.tagNumber)],
);

export const keyMovements = pgTable(
  'key_movements',
  {
    ...appendOnlyColumns(),
    keyId: uuid().notNull().references(() => propertyKeys.id, { onDelete: 'cascade' }),
    action: keyAction().notNull(),
    toHolderType: keyHolderType(),
    toUserId: uuid().references(() => users.id),
    toContactId: uuid().references(() => contacts.id),
    visitId: uuid().references(() => visits.id),
    purpose: text(),
    dueBackAt: tstz(),
    occurredAt: tstz().notNull().defaultNow(),
  },
  (t) => [index().on(t.organisationId, t.keyId, t.occurredAt)],
);

export const inspections = pgTable(
  'inspections',
  {
    ...tenantColumns(),
    leaseId: uuid().references(() => leases.id),
    propertyId: uuid().notNull().references(() => properties.id),
    kind: inspectionKind().notNull(),
    inspectorUserId: uuid().references(() => users.id),
    scheduledAt: tstz(),
    completedAt: tstz(),
    checklist: jsonb()
      .$type<{ room: string; item: string; condition: 'good' | 'fair' | 'damaged' | 'missing'; note?: string; mediaIds?: string[] }[]>()
      .notNull()
      .default([]),
    meterReadings: jsonb().$type<{ meter: string; reading: number; mediaId?: string }[]>().notNull().default([]),
    signedByTenantAt: tstz(),
    signedByLandlordAt: tstz(),
    reportMediaId: uuid().references(() => media.id),
    damagesPaise: paise(),
  },
  (t) => [index().on(t.organisationId, t.leaseId), index().on(t.organisationId, t.propertyId)],
);

