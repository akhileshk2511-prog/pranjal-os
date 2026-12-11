// CMS: media library, pages and versions, reusable blocks, blog/guides, area guides,
// menus, redirects, forms, reviews, site settings.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, index, inet, integer, jsonb, pgTable, smallint, text, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';
import { appendOnlyColumns, live, tenantColumns, tsvector, tstz } from './_columns';
import { users } from './core';
import { mediaKind, pageKind, postKind, publishStatus, reviewSource } from './enums';

type Seo = { title?: string; description?: string; ogImageMediaId?: string; canonical?: string; noindex?: boolean };
/** Ordered block tree stored as JSON. Each block: { id, type, props, children? }. Validated by zod in src/modules/cms. */
export type BlockTree = { id: string; type: string; props: Record<string, unknown>; children?: BlockTree[] }[];

export const mediaFolders = pgTable(
  'media_folders',
  {
    ...tenantColumns(),
    name: text().notNull(),
    parentId: uuid().references((): AnyPgColumn => mediaFolders.id),
  },
  (t) => [index().on(t.organisationId, t.parentId)],
);

export const media = pgTable(
  'media',
  {
    ...tenantColumns(),
    folderId: uuid().references(() => mediaFolders.id),
    kind: mediaKind().notNull(),
    bucket: text().notNull(), // public-media | private-docs | recordings
    storageKey: text().notNull(),
    isPublic: boolean().notNull().default(false),
    originalName: text(),
    mime: text().notNull(),
    sizeBytes: integer().notNull(),
    width: integer(),
    height: integer(),
    durationSeconds: integer(),
    checksum: text(),
    alt: text(),
    caption: text(),
    aiCaption: text(),
    aiTags: text().array().notNull().default(sql`'{}'::text[]`),
    tags: text().array().notNull().default(sql`'{}'::text[]`),
    blurDataUrl: text(), // LQIP generated at upload
    watermarkedKey: text(),
    exifStripped: boolean().notNull().default(false),
    variants: jsonb().$type<Record<string, { key: string; width: number; format: 'avif' | 'webp' | 'jpeg' }>>(),
  },
  (t) => [
    index().on(t.organisationId, t.folderId, t.createdAt),
    index().on(t.organisationId, t.kind),
    index().using('gin', t.tags),
    uniqueIndex().on(t.bucket, t.storageKey),
  ],
);

export const pages = pgTable(
  'pages',
  {
    ...tenantColumns(),
    kind: pageKind().notNull().default('landing'),
    slug: text().notNull(), // "/" for home
    title: text().notNull(),
    locale: text().notNull().default('en'),
    status: publishStatus().notNull().default('draft'),
    draftBlocks: jsonb().$type<BlockTree>().notNull().default([]),
    publishedVersionId: uuid(),
    scheduledAt: tstz(),
    publishedAt: tstz(),
    seo: jsonb().$type<Seo>(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.slug, t.locale).where(live), index().on(t.organisationId, t.status)],
);

/** Immutable snapshot on every publish; rollback = publish an older version again. */
export const pageVersions = pgTable(
  'page_versions',
  {
    ...appendOnlyColumns(),
    pageId: uuid().notNull().references(() => pages.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    blocks: jsonb().$type<BlockTree>().notNull(),
    seo: jsonb().$type<Seo>(),
    note: text(),
  },
  (t) => [uniqueIndex().on(t.pageId, t.version)],
);

/** Reusable saved blocks ("Block" in the data model): a CTA, a trust strip, a FAQ set. */
export const blocks = pgTable(
  'blocks',
  {
    ...tenantColumns(),
    name: text().notNull(),
    type: text().notNull(), // hero, listing_grid, area_cards, text, image, gallery, video, testimonial, faq, cta, form, calculator, map, team, stats
    props: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    isGlobal: boolean().notNull().default(false),
  },
  (t) => [index().on(t.organisationId, t.type)],
);

export const categories = pgTable(
  'categories',
  {
    ...tenantColumns(),
    kind: postKind().notNull(),
    name: text().notNull(),
    slug: text().notNull(),
    parentId: uuid().references((): AnyPgColumn => categories.id),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.kind, t.slug).where(live)],
);

export const posts = pgTable(
  'posts',
  {
    ...tenantColumns(),
    kind: postKind().notNull(),
    slug: text().notNull(),
    title: text().notNull(),
    excerpt: text(),
    body: jsonb().$type<Record<string, unknown>>().notNull().default({}), // TipTap JSON
    bodyText: text(), // plain text for search and llms.txt
    coverMediaId: uuid().references(() => media.id),
    authorUserId: uuid().references(() => users.id),
    categoryId: uuid().references(() => categories.id),
    status: publishStatus().notNull().default('draft'),
    scheduledAt: tstz(),
    publishedAt: tstz(),
    locale: text().notNull().default('en'),
    readingMinutes: smallint(),
    relatedListingIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    relatedMicroMarketIds: uuid().array().notNull().default(sql`'{}'::uuid[]`),
    faqs: jsonb().$type<{ q: string; a: string }[]>().notNull().default([]),
    seo: jsonb().$type<Seo>(),
    search: tsvector().generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title,'')), 'A') || setweight(to_tsvector('english', coalesce(body_text,'')), 'C')`,
    ),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.kind, t.slug, t.locale).where(live),
    index().on(t.organisationId, t.status, t.publishedAt),
    index().using('gin', t.search),
  ],
);

export const areaGuides = pgTable(
  'area_guides',
  {
    ...tenantColumns(),
    microMarketId: uuid().notNull(), // micro_markets.id (FK in migration; avoids import cycle with properties)
    slug: text().notNull(),
    title: text().notNull(),
    locale: text().notNull().default('en'),
    intro: text(),
    sections: jsonb()
      .$type<{ key: string; heading: string; body: Record<string, unknown> }[]>()
      .notNull()
      .default([]), // overview, connectivity, schools, good_and_could_be_better, lifestyle
    faqs: jsonb().$type<{ q: string; a: string }[]>().notNull().default([]),
    heroMediaId: uuid().references(() => media.id),
    status: publishStatus().notNull().default('draft'),
    publishedAt: tstz(),
    lastReviewedAt: tstz(),
    seo: jsonb().$type<Seo>(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.slug, t.locale).where(live), index().on(t.organisationId, t.microMarketId)],
);

export const menus = pgTable(
  'menus',
  {
    ...tenantColumns(),
    key: text().notNull(), // header, footer, footer_legal, mobile
    locale: text().notNull().default('en'),
    items: jsonb().$type<{ label: string; href: string; children?: { label: string; href: string }[] }[]>().notNull().default([]),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key, t.locale)],
);

export const redirects = pgTable(
  'redirects',
  {
    ...tenantColumns(),
    fromPath: text().notNull(),
    toPath: text().notNull(),
    statusCode: smallint().notNull().default(301),
    hits: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
    isAuto: boolean().notNull().default(false), // created on slug change
  },
  (t) => [uniqueIndex().on(t.organisationId, t.fromPath).where(live)],
);

export const forms = pgTable(
  'forms',
  {
    ...tenantColumns(),
    key: text().notNull(), // contact, owner_listing, visit_request, brochure_gate, saved_search, careers
    name: text().notNull(),
    fields: jsonb()
      .$type<{ name: string; label: string; type: string; required: boolean; options?: string[]; mapTo?: string }[]>()
      .notNull()
      .default([]),
    routing: jsonb().$type<{ sourceKey?: string; campaignId?: string; pipelineId?: string; assignToUserId?: string }>().notNull().default({}),
    consentText: text().notNull(),
    consentVersion: text().notNull().default('v1'),
    successMessage: text(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key).where(live)],
);

export const formSubmissions = pgTable(
  'form_submissions',
  {
    ...appendOnlyColumns(),
    formId: uuid().notNull().references(() => forms.id),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    leadId: uuid(),
    contactId: uuid(),
    pageUrl: text(),
    utm: jsonb().$type<Record<string, string>>(),
    ipHash: text(),
    ip: inet(),
    userAgent: text(),
    consentGiven: boolean().notNull().default(false),
    spamScore: smallint(),
  },
  (t) => [index().on(t.organisationId, t.formId, t.createdAt)],
);

export const reviews = pgTable(
  'reviews',
  {
    ...tenantColumns(),
    source: reviewSource().notNull(),
    externalId: text(),
    authorName: text().notNull(),
    rating: smallint().notNull(),
    body: text(),
    reviewedAt: tstz().notNull(),
    reply: text(),
    replyDraft: text(), // AI draft, needs human approval
    repliedAt: tstz(),
    isPublished: boolean().notNull().default(false), // real reviews only
    contactId: uuid(),
    dealId: uuid(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.source, t.externalId), index().on(t.organisationId, t.isPublished, t.reviewedAt)],
);

export const reviewRequests = pgTable(
  'review_requests',
  {
    ...tenantColumns(),
    contactId: uuid().notNull(),
    dealId: uuid(),
    channel: text().notNull().default('whatsapp'),
    link: text().notNull(),
    sentAt: tstz(),
    clickedAt: tstz(),
    status: text().notNull().default('pending'),
  },
  (t) => [index().on(t.organisationId, t.status)],
);

export const siteSettings = pgTable(
  'site_settings',
  {
    ...tenantColumns(),
    key: text().notNull(), // contact, social, rera, offices, tracking, legal
    value: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key)],
);
