// Inventory: micro-markets, buildings/societies, developers, projects, towers, floors, units,
// physical properties, owners, mandates, listings, media, documents, price history, publications.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, date, index, integer, jsonb, numeric, pgTable, smallint, text, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { appendOnlyColumns, latLng, live, paise, sqft, tenantColumns, tsvector, tstz } from './_columns';
import { media } from './cms';
import { contacts } from './contacts';
import { users } from './core';
import {
  certStatus, displayPriceRule, documentKind, facing, furnishing, listingMediaRole, listingStatus, listingType,
  mandateKind, mandateStatus, ownerRelation, paymentPlanKind, petPolicy, planTrigger, priceField, priceQualifier,
  projectStatus, propertySegment, propertyType, publicationChannel, publicationStatus, tenantProfile, unitStatus,
} from './enums';
import { leads } from './leads';

type Seo = { title?: string; description?: string; ogImageMediaId?: string; canonical?: string; noindex?: boolean };

export const microMarkets = pgTable(
  'micro_markets',
  {
    ...tenantColumns(),
    name: text().notNull(), // Lokhandwala, Four Bungalows ...
    slug: text().notNull(),
    parentId: uuid().references((): AnyPgColumn => microMarkets.id), // Andheri West > Lokhandwala
    city: text().notNull().default('Mumbai'),
    pincodes: text().array().notNull().default(sql`'{}'::text[]`),
    ...latLng(),
    boundary: jsonb().$type<GeoJSON>(), // GeoJSON polygon for map overlays
    isPrimary: boolean().notNull().default(false), // Pranjal core market
    isPublished: boolean().notNull().default(true),
    position: integer().notNull().default(0),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.slug).where(live), index().on(t.organisationId, t.parentId)],
);

export const amenities = pgTable(
  'amenities',
  {
    ...tenantColumns(),
    key: text().notNull(), // gym, pool, power_backup, lift, security_24x7, club_house ...
    name: text().notNull(),
    category: text().notNull(), // building | unit | project | commercial
    icon: text(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key)],
);

export const developers = pgTable(
  'developers',
  {
    ...tenantColumns(),
    name: text().notNull(),
    slug: text().notNull(),
    website: text(),
    logoMediaId: uuid().references(() => media.id),
    description: text(),
    isPartner: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.slug).where(live)],
);

/** Building or society. Powers /buildings/[slug] and the society database. */
export const buildings = pgTable(
  'buildings',
  {
    ...tenantColumns(),
    name: text().notNull(),
    slug: text().notNull(),
    microMarketId: uuid().notNull().references(() => microMarkets.id),
    developerId: uuid().references(() => developers.id),
    address: text(),
    landmark: text(),
    pincode: text(),
    ...latLng(),
    yearBuilt: smallint(),
    totalFloors: smallint(),
    wings: text().array().notNull().default(sql`'{}'::text[]`),
    unitsCount: integer(),
    ocStatus: certStatus().notNull().default('unknown'),
    ccStatus: certStatus().notNull().default('unknown'),
    societyRegistered: boolean(),
    amenityKeys: text().array().notNull().default(sql`'{}'::text[]`),
    description: text(),
    stats: jsonb().$type<{ rentBands?: Record<string, [number, number]>; saleBandsPsf?: [number, number]; dealsCount?: number }>(),
    isPublished: boolean().notNull().default(false),
    seo: jsonb().$type<Seo>(),
    search: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(address,'') || ' ' || coalesce(landmark,''))`,
    ),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.slug).where(live),
    index().on(t.organisationId, t.microMarketId),
    index().using('gin', t.search),
    index().using('gin', t.name.op('gin_trgm_ops')),
    index().on(t.lat, t.lng),
  ],
);

export const projects = pgTable(
  'projects',
  {
    ...tenantColumns(),
    name: text().notNull(),
    slug: text().notNull(),
    developerId: uuid().references(() => developers.id),
    microMarketId: uuid().notNull().references(() => microMarkets.id),
    address: text(),
    ...latLng(),
    reraNumbers: text().array().notNull().default(sql`'{}'::text[]`),
    reraCheckedAt: tstz(),
    reraQrMediaId: uuid().references(() => media.id),
    status: projectStatus().notNull(),
    launchDate: date(),
    possessionDate: date(),
    landAreaSqft: sqft(),
    configurations: jsonb().$type<{ bhk: number; carpetMin: number; carpetMax: number; priceFromPaise?: number }[]>().notNull().default([]),
    priceFromPaise: paise(),
    priceToPaise: paise(),
    amenityKeys: text().array().notNull().default(sql`'{}'::text[]`),
    brochureMediaId: uuid().references(() => media.id),
    description: text(),
    highlights: text().array().notNull().default(sql`'{}'::text[]`),
    isMandated: boolean().notNull().default(false), // Pranjal acts for the developer
    isPublished: boolean().notNull().default(false),
    seo: jsonb().$type<Seo>(),
    search: tsvector().generatedAlwaysAs(sql`to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,''))`),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.slug).where(live),
    index().on(t.organisationId, t.microMarketId, t.status),
    index().using('gin', t.search),
  ],
);

export const towers = pgTable(
  'towers',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
    buildingId: uuid().references(() => buildings.id),
    name: text().notNull(),
    floorsCount: smallint().notNull(),
    unitsPerFloor: smallint(),
    reraNumber: text(),
    possessionDate: date(),
    constructionStage: text(),
    position: integer().notNull().default(0),
  },
  (t) => [index().on(t.organisationId, t.projectId)],
);

export const floors = pgTable(
  'floors',
  {
    ...tenantColumns(),
    towerId: uuid().notNull().references(() => towers.id, { onDelete: 'cascade' }),
    number: smallint().notNull(),
    label: text(),
    floorRisePaisePerSqft: paise(),
  },
  (t) => [uniqueIndex().on(t.towerId, t.number)],
);

export const constructionMilestones = pgTable(
  'construction_milestones',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
    towerId: uuid().references(() => towers.id),
    name: text().notNull(), // Plinth, 5th slab, Possession ...
    sequence: integer().notNull(),
    plannedDate: date(),
    achievedAt: tstz(),
    proofMediaId: uuid().references(() => media.id),
  },
  (t) => [index().on(t.organisationId, t.projectId, t.sequence)],
);

export const pricingSchemes = pgTable(
  'pricing_schemes',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    validFrom: date(),
    validTo: date(),
    baseRatePaisePerSqft: paise().notNull(),
    floorRiseRules: jsonb().$type<{ fromFloor: number; paisePerSqftPerFloor: number }[]>().notNull().default([]),
    plcRules: jsonb().$type<{ key: string; label: string; paisePerSqft?: number; fixedPaise?: number }[]>().notNull().default([]),
    parkingPaise: paise(),
    otherCharges: jsonb()
      .$type<{ key: string; label: string; fixedPaise?: number; percent?: number; gstPercent?: number; bankAccountId?: string }[]>()
      .notNull()
      .default([]),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.projectId, t.isActive)],
);

export const paymentPlans = pgTable(
  'payment_plans',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: paymentPlanKind().notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index().on(t.organisationId, t.projectId)],
);

export const paymentPlanStages = pgTable(
  'payment_plan_stages',
  {
    ...tenantColumns(),
    planId: uuid().notNull().references(() => paymentPlans.id, { onDelete: 'cascade' }),
    sequence: integer().notNull(),
    name: text().notNull(),
    percent: numeric({ precision: 6, scale: 3, mode: 'number' }).notNull(),
    trigger: planTrigger().notNull(),
    daysOffset: integer(),
    milestoneId: uuid().references(() => constructionMilestones.id),
  },
  (t) => [uniqueIndex().on(t.planId, t.sequence)],
);

/** New-project inventory unit (tower grid cell). */
export const units = pgTable(
  'units',
  {
    ...tenantColumns(),
    projectId: uuid().notNull().references(() => projects.id, { onDelete: 'cascade' }),
    towerId: uuid().notNull().references(() => towers.id, { onDelete: 'cascade' }),
    floorId: uuid().notNull().references(() => floors.id),
    unitNumber: text().notNull(),
    bhk: numeric({ precision: 3, scale: 1, mode: 'number' }),
    unitType: text(), // 2BHK-A
    carpetSqft: sqft(),
    builtUpSqft: sqft(),
    superBuiltUpSqft: sqft(),
    facing: facing(),
    view: text(),
    plcKeys: text().array().notNull().default(sql`'{}'::text[]`),
    pricingSchemeId: uuid().references(() => pricingSchemes.id),
    status: unitStatus().notNull().default('available'),
    holdByUserId: uuid().references(() => users.id),
    holdLeadId: uuid().references((): AnyPgColumn => leads.id),
    holdExpiresAt: tstz(),
    version: integer().notNull().default(1), // optimistic lock for hold/booking races
  },
  (t) => [
    uniqueIndex().on(t.towerId, t.unitNumber),
    index().on(t.organisationId, t.projectId, t.status),
    index('units_hold_expiry_idx').on(t.holdExpiresAt).where(sql`status = 'hold'`),
  ],
);

export const unitHolds = pgTable(
  'unit_holds',
  {
    ...appendOnlyColumns(),
    unitId: uuid().notNull().references(() => units.id, { onDelete: 'cascade' }),
    leadId: uuid().references((): AnyPgColumn => leads.id),
    userId: uuid().references(() => users.id),
    partnerId: uuid(),
    startedAt: tstz().notNull().defaultNow(),
    expiresAt: tstz().notNull(),
    releasedAt: tstz(),
    releaseReason: text(), // expired, booked, manual
  },
  (t) => [index().on(t.organisationId, t.unitId, t.startedAt)],
);

/** Physical unit (flat, shop, office). One property can have many listings over time. */
export const properties = pgTable(
  'properties',
  {
    ...tenantColumns(),
    buildingId: uuid().references(() => buildings.id),
    unitId: uuid().references(() => units.id), // when it is a new-project unit
    microMarketId: uuid().notNull().references(() => microMarkets.id),
    propertyType: propertyType().notNull(),
    segment: propertySegment().notNull().default('residential'),
    wing: text(),
    unitNumber: text(), // private: never shown publicly
    floorNumber: smallint(),
    totalFloors: smallint(),
    bhk: numeric({ precision: 3, scale: 1, mode: 'number' }),
    bathrooms: smallint(),
    balconies: smallint(),
    carpetSqft: sqft(),
    builtUpSqft: sqft(),
    superBuiltUpSqft: sqft(),
    facing: facing(),
    view: text(),
    furnishing: furnishing(),
    furnishingInventory: jsonb().$type<{ item: string; qty: number; condition?: string }[]>().notNull().default([]),
    coveredParking: smallint().notNull().default(0),
    openParking: smallint().notNull().default(0),
    ageYears: smallint(),
    ocStatus: certStatus().notNull().default('unknown'),
    ccStatus: certStatus().notNull().default('unknown'),
    address: text(),
    ...latLng(),
    maintenancePaiseMonthly: paise(),
    propertyTaxPaiseYearly: paise(),
    amenityKeys: text().array().notNull().default(sql`'{}'::text[]`),
    keysLocation: text(),
    // commercial specifics
    workstations: integer(),
    cabins: smallint(),
    powerLoadKw: numeric({ precision: 8, scale: 2, mode: 'number' }),
    internalNotes: text(),
  },
  (t) => [
    index().on(t.organisationId, t.buildingId),
    index().on(t.organisationId, t.microMarketId, t.propertyType),
    index().on(t.lat, t.lng),
  ],
);

export const propertyOwners = pgTable(
  'property_owners',
  {
    ...tenantColumns(),
    propertyId: uuid().notNull().references(() => properties.id, { onDelete: 'cascade' }),
    contactId: uuid().notNull().references(() => contacts.id),
    relation: ownerRelation().notNull().default('owner'),
    sharePercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
    isPrimary: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.propertyId, t.contactId), index().on(t.organisationId, t.contactId)],
);

export const mandates = pgTable(
  'mandates',
  {
    ...tenantColumns(),
    propertyId: uuid().notNull().references(() => properties.id),
    ownerContactId: uuid().notNull().references(() => contacts.id),
    kind: mandateKind().notNull(),
    status: mandateStatus().notNull().default('draft'),
    startDate: date(),
    endDate: date(),
    commissionPercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
    commissionMonths: numeric({ precision: 4, scale: 2, mode: 'number' }),
    commissionTerms: text(),
    agreementMediaId: uuid().references(() => media.id),
    signedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.propertyId), index().on(t.organisationId, t.status, t.endDate)],
);

/** Commercial offer on a property (or new-project unit). This is what the website and portals show. */
export const listings = pgTable(
  'listings',
  {
    ...tenantColumns(),
    code: text().notNull(), // PP-R-1042 (R rent, S sale, L lease, N new project, C commercial)
    slug: text().notNull(),
    propertyId: uuid().notNull().references(() => properties.id),
    unitId: uuid().references(() => units.id),
    projectId: uuid().references(() => projects.id),
    mandateId: uuid().references(() => mandates.id),
    listingType: listingType().notNull(),
    status: listingStatus().notNull().default('draft'),
    title: text().notNull(),
    titleIsAi: boolean().notNull().default(false),
    description: text(),
    highlights: text().array().notNull().default(sql`'{}'::text[]`),
    // price
    pricePaise: paise(),
    rentPaiseMonthly: paise(),
    depositPaise: paise(),
    maintenanceIncluded: boolean(),
    priceQualifier: priceQualifier().notNull().default('negotiable'),
    pricePerSqftPaise: paise(), // carpet basis, maintained by app on write
    brokerageTerms: text(),
    brokeragePercent: numeric({ precision: 5, scale: 2, mode: 'number' }),
    brokerageMonths: numeric({ precision: 4, scale: 2, mode: 'number' }),
    // availability and preferences (fair-housing guard: only these neutral values)
    availableFrom: date(),
    lockInMonths: smallint(),
    preferredTenants: tenantProfile().array().notNull().default(sql`'{}'::tenant_profile[]`),
    petPolicy: petPolicy(),
    exclusive: boolean().notNull().default(false),
    agentUserId: uuid().references(() => users.id),
    // denormalised search columns, copied from property on write (keeps public search to one table)
    microMarketId: uuid().notNull().references(() => microMarkets.id),
    buildingId: uuid().references(() => buildings.id),
    propertyType: propertyType().notNull(),
    segment: propertySegment().notNull(),
    bhk: numeric({ precision: 3, scale: 1, mode: 'number' }),
    carpetSqft: sqft(),
    furnishing: furnishing(),
    floorNumber: smallint(),
    parkingCount: smallint(),
    ...latLng(),
    // website fields
    isPublished: boolean().notNull().default(false),
    publishedAt: tstz(),
    headline: text(),
    seo: jsonb().$type<Seo>(),
    featured: boolean().notNull().default(false),
    displayPriceRule: displayPriceRule().notNull().default('show'),
    hideUnitNumber: boolean().notNull().default(true),
    videoUrl: text(),
    tourUrl: text(),
    reelUrl: text(),
    // quality and freshness
    photoReady: boolean().notNull().default(false),
    photoReadiness: jsonb().$type<Record<string, boolean>>().notNull().default({}),
    verifiedAt: tstz(),
    verifiedBy: uuid().references(() => users.id),
    lastVisitedAt: tstz(),
    expiresAt: tstz(),
    previousPricePaise: paise(), // for "Price reduced by" badge
    priceChangedAt: tstz(),
    // counters (updated by jobs)
    viewCount: integer().notNull().default(0),
    enquiryCount: integer().notNull().default(0),
    shareCount: integer().notNull().default(0),
    visitCount: integer().notNull().default(0),
    internalNotes: text(),
    search: tsvector().generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce(code,'') || ' ' || coalesce(title,'')), 'A') || setweight(to_tsvector('english', coalesce(description,'')), 'C')`,
    ),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.code),
    uniqueIndex().on(t.organisationId, t.slug).where(live),
    index().on(t.organisationId, t.status, t.listingType).where(live),
    index().on(t.organisationId, t.microMarketId, t.listingType, t.status).where(live),
    index().on(t.organisationId, t.agentUserId, t.status),
    index().on(t.organisationId, t.propertyId),
    index().on(t.organisationId, t.buildingId),
    index().on(t.organisationId, t.projectId),
    index('listings_public_rent_idx')
      .on(t.organisationId, t.microMarketId, t.bhk, t.rentPaiseMonthly)
      .where(sql`is_published and deleted_at is null and listing_type in ('rent','lease')`),
    index('listings_public_sale_idx')
      .on(t.organisationId, t.microMarketId, t.bhk, t.pricePaise)
      .where(sql`is_published and deleted_at is null and listing_type not in ('rent','lease')`),
    index().on(t.lat, t.lng).where(sql`is_published`),
    index().using('gin', t.search),
    index().using('gin', t.title.op('gin_trgm_ops')),
  ],
);

export const listingMedia = pgTable(
  'listing_media',
  {
    ...tenantColumns(),
    listingId: uuid().references(() => listings.id, { onDelete: 'cascade' }),
    propertyId: uuid().references(() => properties.id, { onDelete: 'cascade' }),
    buildingId: uuid().references(() => buildings.id, { onDelete: 'cascade' }),
    projectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
    mediaId: uuid().notNull().references(() => media.id),
    role: listingMediaRole().notNull().default('photo'),
    roomTag: text(), // living, kitchen, bedroom_1, view, building, amenity
    caption: text(),
    alt: text(),
    position: integer().notNull().default(0),
    isCover: boolean().notNull().default(false),
    isActualPhoto: boolean().notNull().default(true), // false = artist's impression
    isPublic: boolean().notNull().default(true),
  },
  (t) => [
    index().on(t.organisationId, t.listingId, t.position),
    index().on(t.organisationId, t.buildingId),
    index().on(t.organisationId, t.projectId),
  ],
);

export const listingDocuments = pgTable(
  'listing_documents',
  {
    ...tenantColumns(),
    listingId: uuid().references(() => listings.id, { onDelete: 'cascade' }),
    propertyId: uuid().references(() => properties.id, { onDelete: 'cascade' }),
    kind: documentKind().notNull(),
    mediaId: uuid().notNull().references(() => media.id),
    verifiedAt: tstz(),
    verifiedBy: uuid().references(() => users.id),
    expiresAt: tstz(),
    notes: text(),
  },
  (t) => [index().on(t.organisationId, t.propertyId), index().on(t.organisationId, t.listingId)],
);

export const priceHistory = pgTable(
  'price_history',
  {
    ...appendOnlyColumns(),
    listingId: uuid().notNull().references(() => listings.id, { onDelete: 'cascade' }),
    field: priceField().notNull(),
    oldPaise: paise(),
    newPaise: paise(),
  },
  (t) => [index().on(t.organisationId, t.listingId, t.createdAt)],
);

export const listingPublications = pgTable(
  'listing_publications',
  {
    ...tenantColumns(),
    listingId: uuid().notNull().references(() => listings.id, { onDelete: 'cascade' }),
    channel: publicationChannel().notNull(),
    status: publicationStatus().notNull().default('pending'),
    externalId: text(),
    externalUrl: text(),
    publishedAt: tstz(),
    lastSyncedAt: tstz(),
    error: text(),
  },
  (t) => [uniqueIndex().on(t.listingId, t.channel), index().on(t.organisationId, t.channel, t.status)],
);

type GeoJSON = { type: string; coordinates: unknown };
