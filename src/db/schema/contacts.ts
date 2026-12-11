// People and companies: leads, buyers, tenants, owners, landlords, co-brokers, partners, vendors.
import { sql } from 'drizzle-orm';
import { boolean, date, index, inet, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { appendOnlyColumns, live, tenantColumns, tsvector, tstz } from './_columns';
import { users } from './core';
import {
  consentPurpose, consentStatus, contactKind, contactRole, dpdpRequestKind, messageChannel, portalKind, requestStatus,
  subjectType, suppressionReason,
} from './enums';

export const contacts = pgTable(
  'contacts',
  {
    ...tenantColumns(),
    kind: contactKind().notNull().default('person'),
    firstName: text(),
    lastName: text(),
    fullName: text().notNull(),
    companyName: text(),
    primaryPhone: text(), // E.164, e.g. +919000001234
    phoneNormalized: text(), // last 10 digits, used for dedupe-as-you-type
    altPhones: text().array().notNull().default(sql`'{}'::text[]`),
    whatsappPhone: text(),
    primaryEmail: text(),
    altEmails: text().array().notNull().default(sql`'{}'::text[]`),
    roles: contactRole().array().notNull().default(sql`'{}'::contact_role[]`),
    language: text(),
    isNri: boolean().notNull().default(false),
    country: text().notNull().default('IN'),
    city: text(),
    address: jsonb().$type<{ line1?: string; line2?: string; locality?: string; city?: string; pincode?: string; state?: string }>(),
    dateOfBirth: date(),
    anniversaryDate: date(),
    ownerUserId: uuid().references(() => users.id),
    doNotContact: boolean().notNull().default(false),
    dnd: boolean().notNull().default(false), // TRAI NCPR registry result
    lastContactedAt: tstz(),
    customFields: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    notes: text(),
    search: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(full_name,'') || ' ' || coalesce(company_name,'') || ' ' || coalesce(primary_email,'') || ' ' || coalesce(phone_normalized,''))`,
    ),
  },
  (t) => [
    index().on(t.organisationId, t.phoneNormalized).where(live),
    index().on(t.organisationId, t.primaryEmail).where(live),
    index().using('gin', t.phoneNormalized.op('gin_trgm_ops')),
    index().using('gin', t.fullName.op('gin_trgm_ops')),
    index().using('gin', t.search),
    index().using('gin', t.roles),
    index().on(t.organisationId, t.ownerUserId),
    index().on(t.organisationId, t.createdAt),
  ],
);

export const contactRelations = pgTable(
  'contact_relations',
  {
    ...tenantColumns(),
    contactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    relatedContactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    relation: text().notNull(), // spouse, family, employee_of, authorised_rep
  },
  (t) => [uniqueIndex().on(t.contactId, t.relatedContactId, t.relation)],
);

/** DPDP Act consent records: one row per purpose capture or withdrawal, never edited. */
export const contactConsents = pgTable(
  'contact_consents',
  {
    ...appendOnlyColumns(),
    contactId: uuid().notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    purpose: consentPurpose().notNull(),
    status: consentStatus().notNull(),
    source: text().notNull(), // website_form:contact, kiosk, whatsapp_optin, portal_import ...
    noticeVersion: text(), // version of the consent text shown
    evidence: jsonb().$type<{ formId?: string; pageUrl?: string; ip?: string; text?: string }>(),
    capturedAt: tstz().notNull().defaultNow(),
  },
  (t) => [index().on(t.organisationId, t.contactId, t.purpose, t.capturedAt)],
);

export const dpdpRequests = pgTable(
  'dpdp_requests',
  {
    ...tenantColumns(),
    contactId: uuid().references(() => contacts.id),
    kind: dpdpRequestKind().notNull(),
    status: requestStatus().notNull().default('open'),
    requesterPhone: text(),
    requesterEmail: text(),
    dueAt: tstz(),
    completedAt: tstz(),
    resultMediaId: uuid(),
    notes: text(),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

/** DND, opt-outs, bounces. Checked before every send or dial. */
export const suppressionList = pgTable(
  'suppression_list',
  {
    ...tenantColumns(),
    channel: messageChannel(), // null = all channels incl. calls
    value: text().notNull(), // normalised phone or lower-case email
    reason: suppressionReason().notNull(),
    source: text(),
    expiresAt: tstz(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.value, t.channel).where(live)],
);

export const contactMerges = pgTable(
  'contact_merges',
  {
    ...appendOnlyColumns(),
    primaryContactId: uuid().notNull().references(() => contacts.id),
    mergedContactId: uuid().notNull(),
    snapshot: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (t) => [index().on(t.organisationId, t.primaryContactId)],
);

export const tags = pgTable(
  'tags',
  {
    ...tenantColumns(),
    name: text().notNull(),
    color: text(),
    scope: subjectType(), // null = any
  },
  (t) => [uniqueIndex().on(t.organisationId, t.name).where(live)],
);

export const taggings = pgTable(
  'taggings',
  {
    ...appendOnlyColumns(),
    tagId: uuid().notNull().references(() => tags.id, { onDelete: 'cascade' }),
    entityType: subjectType().notNull(),
    entityId: uuid().notNull(),
  },
  (t) => [uniqueIndex().on(t.tagId, t.entityType, t.entityId), index().on(t.organisationId, t.entityType, t.entityId)],
);

/** Outside users of owner, tenant/buyer and partner portals (OTP login on phone). */
export const portalUsers = pgTable(
  'portal_users',
  {
    ...tenantColumns(),
    kind: portalKind().notNull(),
    contactId: uuid().notNull().references(() => contacts.id),
    partnerId: uuid(),
    phone: text().notNull(),
    isActive: boolean().notNull().default(true),
    lastLoginAt: tstz(),
    lastLoginIp: inet(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.phone, t.kind).where(live), index().on(t.organisationId, t.contactId)],
);
