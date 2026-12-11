// Deals, offers, bookings, KYC, cost sheets, demands, payments, receipts, commissions, invoices, payouts, expenses.
import { sql } from 'drizzle-orm';
import { boolean, date, index, jsonb, numeric, pgTable, smallint, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { paise, tenantColumns, tstz } from './_columns';
import { media } from './cms';
import { contacts } from './contacts';
import { users } from './core';
import {
  bankPurpose, beneficiaryType, bookingStatus, commissionBasis, commissionStatus, dealPartyRole, dealStatus, dealType,
  demandStatus, documentKind, esignStatus, expenseCategory, invoiceKind, invoiceStatus, kycStatus, offerBy, offerStatus,
  paymentMode, paymentStatus, payoutStatus,
} from './enums';
import { campaigns, leads, lostReasons, pipelines, stages } from './leads';
import { leases } from './leases';
import { partners } from './partners';
import {
  constructionMilestones, listings, paymentPlanStages, paymentPlans, pricingSchemes, projects, properties, units,
} from './properties';

export const deals = pgTable(
  'deals',
  {
    ...tenantColumns(),
    code: text().notNull(), // D-2031
    title: text().notNull(),
    dealType: dealType().notNull(),
    pipelineId: uuid().notNull().references(() => pipelines.id),
    stageId: uuid().notNull().references(() => stages.id),
    status: dealStatus().notNull().default('open'),
    leadId: uuid().references(() => leads.id),
    primaryContactId: uuid().notNull().references(() => contacts.id),
    listingId: uuid().references(() => listings.id),
    propertyId: uuid().references(() => properties.id),
    unitId: uuid().references(() => units.id),
    ownerContactId: uuid().references(() => contacts.id),
    coBrokerPartnerId: uuid().references(() => partners.id),
    channelPartnerId: uuid().references(() => partners.id),
    agentUserId: uuid().references(() => users.id),
    valuePaise: paise(), // sale value or annual rent
    expectedCloseDate: date(),
    tokenPaise: paise(),
    tokenReceivedAt: tstz(),
    agreementDate: date(),
    closedAt: tstz(),
    lostReasonId: uuid().references(() => lostReasons.id),
    checklist: jsonb().$type<{ key: string; label: string; done: boolean; mediaId?: string }[]>().notNull().default([]),
    notes: text(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    index().on(t.organisationId, t.stageId),
    index().on(t.organisationId, t.agentUserId, t.status),
    index().on(t.organisationId, t.status, t.closedAt),
    index().on(t.organisationId, t.leadId),
  ],
);

export const dealParticipants = pgTable(
  'deal_participants',
  {
    ...tenantColumns(),
    dealId: uuid().notNull().references(() => deals.id, { onDelete: 'cascade' }),
    role: dealPartyRole().notNull(),
    contactId: uuid().references(() => contacts.id),
    userId: uuid().references(() => users.id),
    partnerId: uuid().references(() => partners.id),
  },
  (t) => [index().on(t.organisationId, t.dealId)],
);

export const offers = pgTable(
  'offers',
  {
    ...tenantColumns(),
    dealId: uuid().notNull().references(() => deals.id, { onDelete: 'cascade' }),
    parentOfferId: uuid(),
    madeBy: offerBy().notNull(),
    amountPaise: paise().notNull(),
    terms: text(),
    status: offerStatus().notNull().default('made'),
    validUntil: tstz(),
  },
  (t) => [index().on(t.organisationId, t.dealId, t.createdAt)],
);

export const bankAccounts = pgTable(
  'bank_accounts',
  {
    ...tenantColumns(),
    projectId: uuid().references(() => projects.id),
    label: text().notNull(),
    bankName: text().notNull(),
    accountName: text().notNull(),
    accountNumberMasked: text().notNull(),
    accountNumberEncrypted: text(),
    ifsc: text().notNull(),
    purpose: bankPurpose().notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.projectId)],
);

export const costSheets = pgTable(
  'cost_sheets',
  {
    ...tenantColumns(),
    unitId: uuid().notNull().references(() => units.id),
    leadId: uuid().references(() => leads.id),
    pricingSchemeId: uuid().references(() => pricingSchemes.id),
    paymentPlanId: uuid().references(() => paymentPlans.id),
    lines: jsonb()
      .$type<{ key: string; label: string; amountPaise: number; gstPaise: number; bankAccountId?: string }[]>()
      .notNull(),
    discountPaise: paise().notNull().default(0),
    totalPaise: paise().notNull(),
    validUntil: tstz(),
    pdfMediaId: uuid().references(() => media.id),
  },
  (t) => [index().on(t.organisationId, t.unitId), index().on(t.organisationId, t.leadId)],
);

export const bookings = pgTable(
  'bookings',
  {
    ...tenantColumns(),
    code: text().notNull(),
    dealId: uuid().references(() => deals.id),
    projectId: uuid().notNull().references(() => projects.id),
    unitId: uuid().notNull().references(() => units.id),
    leadId: uuid().references(() => leads.id),
    channelPartnerId: uuid().references(() => partners.id),
    status: bookingStatus().notNull().default('draft'),
    bookingAmountPaise: paise(),
    agreementValuePaise: paise(),
    costSheetId: uuid().references(() => costSheets.id),
    paymentPlanId: uuid().references(() => paymentPlans.id),
    esignStatus: esignStatus().notNull().default('not_sent'),
    esignRef: text(),
    approvedBy: uuid().references(() => users.id),
    approvedAt: tstz(),
    confirmedAt: tstz(),
    cancelledAt: tstz(),
    cancelReason: text(),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    uniqueIndex('bookings_active_unit_uq').on(t.unitId).where(sql`status <> 'cancelled' and deleted_at is null`),
    index().on(t.organisationId, t.projectId, t.status),
  ],
);

export const bookingApplicants = pgTable(
  'booking_applicants',
  {
    ...tenantColumns(),
    bookingId: uuid().notNull().references(() => bookings.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id),
    isPrimary: boolean().notNull().default(false),
    sharePercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
  },
  (t) => [uniqueIndex().on(t.bookingId, t.contactId)],
);

export const kycDocuments = pgTable(
  'kyc_documents',
  {
    ...tenantColumns(),
    contactId: uuid().notNull().references(() => contacts.id),
    bookingId: uuid().references(() => bookings.id),
    partnerId: uuid().references(() => partners.id),
    kind: documentKind().notNull(),
    numberMasked: text(), // XXXX XXXX 1234
    numberHash: text(), // for duplicate detection, never the raw number
    mediaId: uuid().notNull().references(() => media.id),
    status: kycStatus().notNull().default('pending'),
    verifiedVia: text(), // manual | digio | leegality | mock
    verifiedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.contactId), index().on(t.organisationId, t.bookingId)],
);

export const demands = pgTable(
  'demands',
  {
    ...tenantColumns(),
    code: text().notNull(),
    bookingId: uuid().notNull().references(() => bookings.id),
    planStageId: uuid().references(() => paymentPlanStages.id),
    milestoneId: uuid().references(() => constructionMilestones.id),
    amountPaise: paise().notNull(),
    gstPaise: paise().notNull().default(0),
    interestPaise: paise().notNull().default(0),
    dueDate: date().notNull(),
    status: demandStatus().notNull().default('draft'),
    bankAccountId: uuid().references(() => bankAccounts.id),
    pdfMediaId: uuid().references(() => media.id),
    sentAt: tstz(),
    sentChannels: text().array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code), index().on(t.organisationId, t.status, t.dueDate), index().on(t.organisationId, t.bookingId)],
);

export const payments = pgTable(
  'payments',
  {
    ...tenantColumns(),
    contactId: uuid().references(() => contacts.id),
    dealId: uuid().references(() => deals.id),
    bookingId: uuid().references(() => bookings.id),
    leaseId: uuid().references(() => leases.id),
    demandId: uuid().references(() => demands.id),
    invoiceId: uuid(),
    amountPaise: paise().notNull(),
    gstPaise: paise().notNull().default(0),
    tdsPaise: paise().notNull().default(0),
    mode: paymentMode().notNull(),
    reference: text(),
    bankAccountId: uuid().references(() => bankAccounts.id),
    gatewayOrderId: text(),
    status: paymentStatus().notNull().default('pending'),
    receivedAt: tstz(),
    notes: text(),
  },
  (t) => [
    index().on(t.organisationId, t.bookingId),
    index().on(t.organisationId, t.dealId),
    index().on(t.organisationId, t.status, t.receivedAt),
    uniqueIndex().on(t.gatewayOrderId),
  ],
);

export const receipts = pgTable(
  'receipts',
  {
    ...tenantColumns(),
    code: text().notNull(),
    paymentId: uuid().notNull().references(() => payments.id),
    issuedAt: tstz().notNull().defaultNow(),
    pdfMediaId: uuid().references(() => media.id),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code), uniqueIndex().on(t.paymentId)],
);

export const commissionRules = pgTable(
  'commission_rules',
  {
    ...tenantColumns(),
    name: text().notNull(),
    dealType: dealType(),
    projectId: uuid().references(() => projects.id),
    beneficiary: beneficiaryType().notNull(),
    basis: commissionBasis().notNull(),
    percent: numeric({ precision: 6, scale: 3, mode: 'number' }),
    months: numeric({ precision: 4, scale: 2, mode: 'number' }),
    fixedPaise: paise(),
    slabs: jsonb().$type<{ fromPaise: number; toPaise?: number; percent: number }[]>(),
    split: jsonb().$type<{ role: 'listing_agent' | 'closing_agent' | 'caller' | 'manager'; percent: number }[]>(),
    priority: smallint().notNull().default(0),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.dealType, t.isActive)],
);

export const invoices = pgTable(
  'invoices',
  {
    ...tenantColumns(),
    code: text().notNull(), // GST invoice series, e.g. PP/26-27/0042
    kind: invoiceKind().notNull(),
    billToContactId: uuid().references(() => contacts.id),
    billToPartnerId: uuid().references(() => partners.id),
    fromPartnerId: uuid().references(() => partners.id), // partner invoices raised on us
    dealId: uuid().references(() => deals.id),
    leaseId: uuid().references(() => leases.id),
    issueDate: date().notNull(),
    dueDate: date(),
    placeOfSupply: text().notNull().default('27-Maharashtra'),
    gstin: text(),
    sacCode: text().notNull().default('997221'),
    lines: jsonb().$type<{ label: string; amountPaise: number }[]>().notNull(),
    subtotalPaise: paise().notNull(),
    cgstPaise: paise().notNull().default(0),
    sgstPaise: paise().notNull().default(0),
    igstPaise: paise().notNull().default(0),
    tdsPaise: paise().notNull().default(0),
    totalPaise: paise().notNull(),
    status: invoiceStatus().notNull().default('draft'),
    pdfMediaId: uuid().references(() => media.id),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code), index().on(t.organisationId, t.status, t.issueDate)],
);

export const payouts = pgTable(
  'payouts',
  {
    ...tenantColumns(),
    partnerId: uuid().references(() => partners.id),
    userId: uuid().references(() => users.id),
    amountPaise: paise().notNull(),
    tdsPaise: paise().notNull().default(0),
    status: payoutStatus().notNull().default('pending'),
    paidAt: tstz(),
    reference: text(),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

export const commissions = pgTable(
  'commissions',
  {
    ...tenantColumns(),
    dealId: uuid().references(() => deals.id),
    bookingId: uuid().references(() => bookings.id),
    leaseId: uuid().references(() => leases.id),
    ruleId: uuid().references(() => commissionRules.id),
    beneficiary: beneficiaryType().notNull(),
    userId: uuid().references(() => users.id),
    partnerId: uuid().references(() => partners.id),
    basePaise: paise().notNull(),
    amountPaise: paise().notNull(),
    gstPaise: paise().notNull().default(0),
    tdsPaise: paise().notNull().default(0),
    status: commissionStatus().notNull().default('projected'),
    dueDate: date(),
    invoiceId: uuid().references(() => invoices.id),
    payoutId: uuid().references(() => payouts.id),
  },
  (t) => [
    index().on(t.organisationId, t.status, t.dueDate),
    index().on(t.organisationId, t.userId, t.status),
    index().on(t.organisationId, t.partnerId, t.status),
    index().on(t.organisationId, t.dealId),
  ],
);

export const expenses = pgTable(
  'expenses',
  {
    ...tenantColumns(),
    category: expenseCategory().notNull(),
    dealId: uuid().references(() => deals.id),
    listingId: uuid().references(() => listings.id),
    campaignId: uuid().references(() => campaigns.id),
    vendor: text(),
    amountPaise: paise().notNull(),
    gstPaise: paise().notNull().default(0),
    incurredOn: date().notNull(),
    receiptMediaId: uuid().references(() => media.id),
    note: text(),
  },
  (t) => [index().on(t.organisationId, t.dealId), index().on(t.organisationId, t.campaignId), index().on(t.organisationId, t.incurredOn)],
);
