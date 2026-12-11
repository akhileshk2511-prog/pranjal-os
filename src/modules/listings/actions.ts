'use server';
// Listing mutations. All go through action(): session, RBAC, zod, org-scoped transaction, audit, cache tags.
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import {
  buildings, listingMedia, listingPublications, listings, microMarkets, priceHistory, properties, propertyOwners,
} from '@/db/schema';
import { after } from 'next/server';
import { enqueueMatchRecompute } from '@/modules/matching/jobs';
import { action, ActionError } from '@/lib/action';
import { diff } from '@/lib/audit';
import type { Session } from '@/lib/auth/types';
import { tags } from '@/lib/cache/tags';
import { canTransition, isRental, statusFitsType, STATUS_LABEL, type ListingType, type Segment } from './constants';
import { editableWhere, listingMediaItems } from './queries';
import {
  changeStatusInput, createListingInput, idInput, mediaItemInput, publishInput, reorderMediaInput, roomTagInput,
  updateListingInput, websiteFieldsInput, type ListingPatch,
} from './schema';
import {
  codeLetter, deriveAreas, formatCode, generateTitle, listingSlug, photoReadiness, pricePerSqftPaise,
  segmentFor,
} from './service';

// ---------------------------------------------------------------------------------------------
// helpers

const PROPERTY_KEYS = [
  'propertyType', 'buildingId', 'microMarketId', 'wing', 'unitNumber', 'floorNumber', 'totalFloors', 'bhk', 'bathrooms',
  'balconies', 'carpetSqft', 'builtUpSqft', 'superBuiltUpSqft', 'facing', 'view', 'furnishing', 'furnishingInventory',
  'coveredParking', 'openParking', 'ageYears', 'ocStatus', 'ccStatus', 'address', 'lat', 'lng', 'maintenancePaiseMonthly',
  'propertyTaxPaiseYearly', 'amenityKeys', 'keysLocation', 'workstations', 'cabins', 'powerLoadKw',
] as const;
const LISTING_KEYS = [
  'listingType', 'title', 'description', 'highlights', 'pricePaise', 'rentPaiseMonthly', 'depositPaise', 'maintenanceIncluded',
  'priceQualifier', 'brokerageTerms', 'brokeragePercent', 'brokerageMonths', 'availableFrom', 'lockInMonths',
  'preferredTenants', 'petPolicy', 'exclusive', 'agentUserId', 'internalNotes', 'videoUrl', 'tourUrl', 'reelUrl',
] as const;
/** Property facts copied onto the listing row for one-table search. */
const DENORMALISED = ['microMarketId', 'buildingId', 'propertyType', 'bhk', 'carpetSqft', 'furnishing', 'floorNumber', 'lat', 'lng'] as const;
const TITLE_INPUTS = new Set(['listingType', 'propertyType', 'bhk', 'carpetSqft', 'microMarketId']);

function pick<T extends Record<string, unknown>, K extends readonly string[]>(o: T, keys: K): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in o && o[k] !== undefined) out[k] = o[k] === '' ? null : o[k];
  return out;
}

function purposeOf(type: ListingType, segment: Segment): 'buy' | 'rent' | 'commercial' | 'projects' {
  if (segment === 'commercial') return 'commercial';
  if (type === 'new_project') return 'projects';
  return isRental(type) ? 'rent' : 'buy';
}

async function placeNames(tx: Tx, microMarketId: string): Promise<{ name: string; slug: string; parent: string | null }> {
  const [mm] = await tx
    .select({ name: microMarkets.name, slug: microMarkets.slug, parent: sql<string | null>`(select p.name from micro_markets p where p.id = ${microMarkets.parentId})` })
    .from(microMarkets)
    .where(and(eq(microMarkets.id, microMarketId), isNull(microMarkets.deletedAt)))
    .limit(1);
  if (!mm) throw new ActionError('Pick a locality', { microMarketId: ['Pick a locality'] });
  return mm;
}

async function nextCode(tx: Tx, letter: string): Promise<string> {
  // Per-org counter shared by all letters. The advisory lock serialises concurrent creates in the same org.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ':listing_code'))`);
  const [row] = await tx
    .select({ n: sql<number | null>`max((substring(${listings.code} from '^PP-[A-Z]-([0-9]+)$'))::int)` })
    .from(listings);
  return formatCode(letter, Math.max(1000, Number(row?.n ?? 0)) + 1);
}

/** Tags a website-affecting change must expire. */
/** Undo of a status move is accepted for this long after the move (toast shows for 6 s). */
const UNDO_WINDOW_MS = 60_000;

/** Cache tags returned by a handler, typed loosely so the handler drives inference of the result type. */
function siteTagsOf<T extends { siteTags: string[] }>(_input: unknown, data: T): string[] {
  return data.siteTags;
}

async function siteTags(tx: Tx, listingId: string): Promise<string[]> {
  const [l] = await tx
    .select({ type: listings.listingType, segment: listings.segment, mm: microMarkets.slug, b: buildings.slug })
    .from(listings)
    .innerJoin(microMarkets, eq(microMarkets.id, listings.microMarketId))
    .leftJoin(buildings, eq(buildings.id, listings.buildingId))
    .where(eq(listings.id, listingId));
  if (!l) return [tags.listing(listingId)];
  const out = [tags.listing(listingId), tags.listingsSearch(purposeOf(l.type, l.segment)), tags.locality(l.mm), tags.sitemap('listings')];
  if (l.b) out.push(tags.building(l.b));
  return out;
}

async function loadEditable(tx: Tx, session: Session, id: string, perm: 'edit' | 'delete' = 'edit') {
  const scope = editableWhere(session, perm);
  const [l] = await tx.select().from(listings).where(and(eq(listings.id, id), scope)).limit(1);
  if (!l) throw new ActionError('Listing not found, or you cannot edit it');
  return l;
}

async function refreshReadiness(tx: Tx, listingId: string, segment: Segment): Promise<void> {
  const rows = await tx
    .select({ role: listingMedia.role, roomTag: listingMedia.roomTag, isCover: listingMedia.isCover })
    .from(listingMedia)
    .where(and(eq(listingMedia.listingId, listingId), isNull(listingMedia.deletedAt)));
  const r = photoReadiness(rows, segment);
  await tx.update(listings).set({ photoReady: r.ready, photoReadiness: r.items }).where(eq(listings.id, listingId));
}

// ---------------------------------------------------------------------------------------------
// create

/** Recompute buyer and tenant matches after the response, once the transaction has committed. */
function recompute(session: Session, listingId: string): void {
  after(() => enqueueMatchRecompute('listing', listingId, session.orgId).catch(() => {}));
}

export const createListing = action(
  { module: 'listings', perm: 'create', input: createListingInput, audit: { action: 'create', entityType: 'listings' } },
  async ({ tx, session, input, setAudit }) => {
    const place = await placeNames(tx, input.microMarketId);
    if (input.buildingId) {
      const [b] = await tx.select({ id: buildings.id }).from(buildings).where(and(eq(buildings.id, input.buildingId), isNull(buildings.deletedAt)));
      if (!b) throw new ActionError('That building was not found', { buildingId: ['That building was not found'] });
    }
    const segment = segmentFor(input.propertyType);
    const areas = deriveAreas({ carpet: input.carpetSqft ?? null, builtUp: input.builtUpSqft ?? null, superBuiltUp: input.superBuiltUpSqft ?? null });
    const pv = pick(input as Record<string, unknown>, PROPERTY_KEYS);
    const [prop] = await tx
      .insert(properties)
      .values({
        ...(pv as object),
        propertyType: input.propertyType,
        microMarketId: input.microMarketId,
        segment,
        carpetSqft: areas.carpet,
        builtUpSqft: areas.builtUp,
        superBuiltUpSqft: areas.superBuiltUp,
        organisationId: session.orgId,
        createdBy: session.userId,
        updatedBy: session.userId,
      } as typeof properties.$inferInsert)
      .returning({ id: properties.id });

    if (input.ownerContactId) {
      await tx.insert(propertyOwners).values({
        organisationId: session.orgId, propertyId: prop!.id, contactId: input.ownerContactId, isPrimary: true,
        createdBy: session.userId, updatedBy: session.userId,
      });
    }

    const code = await nextCode(tx, codeLetter(input.listingType, segment));
    const auto = !input.title;
    const title = input.title || generateTitle({
      type: input.listingType, propertyType: input.propertyType, bhk: input.bhk, carpetSqft: areas.carpet,
      microMarket: place.name, parentArea: place.parent,
    });
    const agentUserId = input.agentUserId ?? (session.roleKey === 'agent' ? session.userId : session.userId);
    const lv = pick(input as Record<string, unknown>, LISTING_KEYS);
    delete lv.title;
    const [row] = await tx
      .insert(listings)
      .values({
        ...(lv as object),
        ...(input.id ? { id: input.id } : {}),
        organisationId: session.orgId,
        code,
        slug: listingSlug(title, code),
        propertyId: prop!.id,
        listingType: input.listingType,
        status: input.status,
        title,
        titleIsAi: auto, // true = machine generated (rule based); regenerated on fact edits until a person edits it
        agentUserId,
        microMarketId: input.microMarketId,
        buildingId: input.buildingId ?? null,
        propertyType: input.propertyType,
        segment,
        bhk: input.bhk ?? null,
        carpetSqft: areas.carpet,
        furnishing: input.furnishing ?? null,
        floorNumber: input.floorNumber ?? null,
        parkingCount: (input.coveredParking ?? 0) + (input.openParking ?? 0),
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        pricePerSqftPaise: pricePerSqftPaise({ type: input.listingType, pricePaise: input.pricePaise, rentPaise: input.rentPaiseMonthly, carpetSqft: areas.carpet }),
        createdBy: session.userId,
        updatedBy: session.userId,
      } as typeof listings.$inferInsert)
      .returning({ id: listings.id, code: listings.code, slug: listings.slug, title: listings.title });
    setAudit({ entityId: row!.id, summary: `Created listing ${code}: ${title}` });
    recompute(session, row!.id);
    return row!;
  },
);

// ---------------------------------------------------------------------------------------------
// field level autosave

export const updateListing = action(
  {
    module: 'listings',
    perm: 'edit',
    input: updateListingInput,
    audit: { action: 'update', entityType: 'listings' },
    tags: siteTagsOf,
  },
  async ({ tx, session, input, setAudit }) => {
    const l = await loadEditable(tx, session, input.id);
    const [p] = await tx.select().from(properties).where(eq(properties.id, l.propertyId));
    if (!p) throw new ActionError('Property record missing');
    const patch = input.patch as ListingPatch & Record<string, unknown>;
    const propPatch = pick(patch, PROPERTY_KEYS);
    const listPatch = pick(patch, LISTING_KEYS);

    if (propPatch.microMarketId) await placeNames(tx, propPatch.microMarketId as string);
    if (propPatch.propertyType) propPatch.segment = segmentFor(propPatch.propertyType as never);

    // Area conversion: if one area changed, refresh the derived ones the user has not set.
    const areaTouched = ['carpetSqft', 'builtUpSqft', 'superBuiltUpSqft'].some((k) => k in propPatch);
    if (areaTouched) {
      const next = {
        carpet: (propPatch.carpetSqft ?? p.carpetSqft) as number | null,
        builtUp: ('builtUpSqft' in propPatch ? propPatch.builtUpSqft : 'carpetSqft' in propPatch ? null : p.builtUpSqft) as number | null,
        superBuiltUp: ('superBuiltUpSqft' in propPatch ? propPatch.superBuiltUpSqft : 'superBuiltUpSqft' in propPatch ? null : 'carpetSqft' in propPatch || 'builtUpSqft' in propPatch ? null : p.superBuiltUpSqft) as number | null,
      };
      if ('builtUpSqft' in propPatch && !('carpetSqft' in propPatch)) next.carpet = null;
      const a = deriveAreas(next);
      propPatch.carpetSqft = a.carpet;
      propPatch.builtUpSqft = a.builtUp;
      propPatch.superBuiltUpSqft = a.superBuiltUp;
    }

    if (Object.keys(propPatch).length) {
      await tx.update(properties).set({ ...(propPatch as object), updatedBy: session.userId }).where(eq(properties.id, p.id));
    }

    const merged = { ...p, ...propPatch } as typeof p;
    const type = (listPatch.listingType ?? l.listingType) as ListingType;
    const listingSet: Record<string, unknown> = { ...listPatch };
    for (const k of DENORMALISED) if (k in propPatch) listingSet[k] = propPatch[k];
    if ('propertyType' in propPatch) listingSet.segment = propPatch.segment;
    if ('coveredParking' in propPatch || 'openParking' in propPatch) listingSet.parkingCount = (merged.coveredParking ?? 0) + (merged.openParking ?? 0);

    // Price history and "price reduced" badge.
    const priceFields = [
      ['pricePaise', 'price'],
      ['rentPaiseMonthly', 'rent'],
      ['depositPaise', 'deposit'],
    ] as const;
    for (const [k, field] of priceFields) {
      if (k in listPatch && listPatch[k] !== l[k]) {
        await tx.insert(priceHistory).values({
          organisationId: session.orgId, listingId: l.id, field, oldPaise: l[k], newPaise: (listPatch[k] as number | null) ?? null, createdBy: session.userId,
        });
        if (field !== 'deposit') {
          listingSet.previousPricePaise = l[k];
          listingSet.priceChangedAt = new Date();
        }
      }
    }
    if ('maintenancePaiseMonthly' in propPatch && propPatch.maintenancePaiseMonthly !== p.maintenancePaiseMonthly) {
      await tx.insert(priceHistory).values({
        organisationId: session.orgId, listingId: l.id, field: 'maintenance', oldPaise: p.maintenancePaiseMonthly,
        newPaise: (propPatch.maintenancePaiseMonthly as number | null) ?? null, createdBy: session.userId,
      });
    }

    const pricePsf = pricePerSqftPaise({
      type,
      pricePaise: (listPatch.pricePaise ?? l.pricePaise) as number | null,
      rentPaise: (listPatch.rentPaiseMonthly ?? l.rentPaiseMonthly) as number | null,
      carpetSqft: merged.carpetSqft,
    });
    if (pricePsf !== l.pricePerSqftPaise) listingSet.pricePerSqftPaise = pricePsf;

    // Title: a person's edit wins; machine titles follow the facts.
    if ('title' in listPatch) {
      if (!listPatch.title) {
        listingSet.titleIsAi = true;
        listingSet.title = null; // regenerated below
      } else {
        listingSet.titleIsAi = false;
      }
    }
    const regenerate = (listingSet.titleIsAi ?? l.titleIsAi) && (listingSet.title === null || Object.keys({ ...propPatch, ...listPatch }).some((k) => TITLE_INPUTS.has(k)));
    if (regenerate) {
      const place = await placeNames(tx, merged.microMarketId);
      listingSet.title = generateTitle({
        type, propertyType: merged.propertyType, bhk: merged.bhk, carpetSqft: merged.carpetSqft, microMarket: place.name, parentArea: place.parent,
      });
    }
    if (listingSet.title && listingSet.title !== l.title && !l.isPublished) listingSet.slug = listingSlug(listingSet.title as string, l.code);
    if (listingSet.title === null) delete listingSet.title;

    if (type !== l.listingType && !statusFitsType(l.status, type)) listingSet.status = 'available';

    const [row] = await tx
      .update(listings)
      .set({ ...(listingSet as object), updatedBy: session.userId })
      .where(eq(listings.id, l.id))
      .returning({ id: listings.id, title: listings.title, slug: listings.slug, pricePerSqftPaise: listings.pricePerSqftPaise, isPublished: listings.isPublished });
    if ('propertyType' in propPatch) await refreshReadiness(tx, l.id, merged.segment);

    setAudit({
      entityId: l.id,
      summary: `Updated listing ${l.code}`,
      changes: { ...diff(p as unknown as Record<string, unknown>, propPatch), ...diff(l as unknown as Record<string, unknown>, listPatch) },
    });
    recompute(session, l.id);
    return {
      ...row!,
      carpetSqft: merged.carpetSqft,
      builtUpSqft: merged.builtUpSqft,
      superBuiltUpSqft: merged.superBuiltUpSqft,
      siteTags: row!.isPublished ? await siteTags(tx, l.id) : [],
    };
  },
);

// ---------------------------------------------------------------------------------------------
// status

export const changeListingStatus = action(
  { module: 'listings', perm: 'edit', input: changeStatusInput, audit: { action: 'update', entityType: 'listings' }, tags: siteTagsOf },
  async ({ tx, session, input, setAudit }) => {
    const l = await loadEditable(tx, session, input.id);
    if (input.undo) {
      const fresh = Date.now() - new Date(l.updatedAt).getTime() < UNDO_WINDOW_MS;
      if (l.status !== input.undo.from || !fresh) throw new ActionError('Too late to undo. Change the status again instead.');
      await tx
        .update(listings)
        .set({ status: input.status, updatedBy: session.userId, ...(input.undo.republish ? { isPublished: true } : {}) })
        .where(eq(listings.id, l.id));
      if (input.undo.republish) {
        await tx
          .update(listingPublications)
          .set({ status: 'live', updatedBy: session.userId })
          .where(and(eq(listingPublications.listingId, l.id), eq(listingPublications.channel, 'website')));
      }
      setAudit({ entityId: l.id, summary: `${l.code}: undo, back to ${STATUS_LABEL[input.status]}`, changes: { status: { from: l.status, to: input.status } } });
      const republished = input.undo.republish || l.isPublished;
      recompute(session, l.id);
      return { id: l.id, status: input.status, previous: l.status, unpublished: false, siteTags: republished ? await siteTags(tx, l.id) : [] };
    }
    if (!canTransition(l.status, input.status)) {
      throw new ActionError(`A listing cannot move from ${STATUS_LABEL[l.status]} to ${STATUS_LABEL[input.status]}`);
    }
    if (!statusFitsType(input.status, l.listingType)) {
      throw new ActionError(isRental(l.listingType) ? 'Rentals close as Rented, not Sold' : 'Sale listings close as Sold, not Rented');
    }
    const unpublish = ['draft', 'off_market', 'expired'].includes(input.status) && l.isPublished;
    await tx
      .update(listings)
      .set({ status: input.status, updatedBy: session.userId, ...(unpublish ? { isPublished: false } : {}) })
      .where(eq(listings.id, l.id));
    if (unpublish) {
      await tx
        .update(listingPublications)
        .set({ status: 'removed', updatedBy: session.userId })
        .where(and(eq(listingPublications.listingId, l.id), eq(listingPublications.channel, 'website')));
    }
    setAudit({ entityId: l.id, summary: `${l.code}: ${STATUS_LABEL[l.status]} to ${STATUS_LABEL[input.status]}`, changes: { status: { from: l.status, to: input.status } } });
    recompute(session, l.id);
    return { id: l.id, status: input.status, previous: l.status, unpublished: unpublish, siteTags: l.isPublished ? await siteTags(tx, l.id) : [] };
  },
);

// ---------------------------------------------------------------------------------------------
// publish

export const setListingPublished = action(
  { module: 'listings', perm: 'edit', input: publishInput, audit: { action: 'update', entityType: 'listings' }, tags: siteTagsOf },
  async ({ tx, session, input, setAudit }) => {
    const l = await loadEditable(tx, session, input.id);
    if (input.published) {
      if (['draft', 'off_market', 'expired'].includes(l.status)) {
        throw new ActionError(`Mark the listing Available before publishing (it is ${STATUS_LABEL[l.status]})`);
      }
      const amount = isRental(l.listingType) ? l.rentPaiseMonthly : l.pricePaise;
      if (!amount && l.priceQualifier !== 'on_request') throw new ActionError('Add a price before publishing');
      const [photo] = await tx
        .select({ id: listingMedia.id })
        .from(listingMedia)
        .where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt), eq(listingMedia.role, 'photo')))
        .limit(1);
      if (!photo) throw new ActionError('Add at least one photo before publishing');
    }
    const now = new Date();
    await tx
      .update(listings)
      .set({ isPublished: input.published, publishedAt: input.published ? (l.publishedAt ?? now) : l.publishedAt, updatedBy: session.userId })
      .where(eq(listings.id, l.id));
    await tx
      .insert(listingPublications)
      .values({
        organisationId: session.orgId, listingId: l.id, channel: 'website', status: input.published ? 'live' : 'removed',
        publishedAt: input.published ? now : null, lastSyncedAt: now, createdBy: session.userId, updatedBy: session.userId,
      })
      .onConflictDoUpdate({
        target: [listingPublications.listingId, listingPublications.channel],
        set: { status: input.published ? 'live' : 'removed', publishedAt: input.published ? now : sql`${listingPublications.publishedAt}`, lastSyncedAt: now, deletedAt: null, updatedBy: session.userId },
      });
    setAudit({ entityId: l.id, summary: `${input.published ? 'Published' : 'Unpublished'} ${l.code} on the website`, changes: { isPublished: { from: l.isPublished, to: input.published } } });
    return { id: l.id, isPublished: input.published, siteTags: await siteTags(tx, l.id) };
  },
);

export const saveWebsiteFields = action(
  { module: 'listings', perm: 'edit', input: websiteFieldsInput, audit: { action: 'update', entityType: 'listings' }, tags: siteTagsOf },
  async ({ tx, session, input, setAudit }) => {
    const l = await loadEditable(tx, session, input.id);
    const seo = { ...(l.seo ?? {}) } as Record<string, unknown>;
    if (input.seoTitle !== undefined) seo.title = input.seoTitle || undefined;
    if (input.seoDescription !== undefined) seo.description = input.seoDescription || undefined;
    const set: Partial<typeof listings.$inferInsert> = { seo, updatedBy: session.userId };
    if (input.headline !== undefined) set.headline = input.headline || null;
    if (input.featured !== undefined) set.featured = input.featured;
    if (input.hideUnitNumber !== undefined) set.hideUnitNumber = input.hideUnitNumber;
    if (input.displayPriceRule !== undefined) set.displayPriceRule = input.displayPriceRule;
    await tx.update(listings).set(set).where(eq(listings.id, l.id));
    setAudit({ entityId: l.id, summary: `Updated website fields for ${l.code}`, changes: diff(l as unknown as Record<string, unknown>, set as Record<string, unknown>) });
    return { id: l.id, siteTags: l.isPublished ? await siteTags(tx, l.id) : [] };
  },
);

// ---------------------------------------------------------------------------------------------
// delete, restore, duplicate

export const deleteListing = action(
  { module: 'listings', perm: 'delete', input: idInput, audit: { action: 'delete', entityType: 'listings' }, tags: siteTagsOf },
  async ({ tx, session, input, setAudit }) => {
    const l = await loadEditable(tx, session, input.id, 'delete');
    const st = l.isPublished ? await siteTags(tx, l.id) : [];
    await tx.update(listings).set({ deletedAt: new Date(), updatedBy: session.userId }).where(eq(listings.id, l.id));
    setAudit({ entityId: l.id, summary: `Deleted listing ${l.code}` });
    return { id: l.id, siteTags: st };
  },
);

export const restoreListing = action(
  { module: 'listings', perm: 'delete', input: idInput, audit: { action: 'restore', entityType: 'listings' }, tags: siteTagsOf },
  async ({ tx, session, input, setAudit }) => {
    const scope = editableWhere(session, 'delete');
    const [l] = await tx.select().from(listings).where(and(eq(listings.id, input.id), scope)).limit(1);
    if (!l) throw new ActionError('Listing not found');
    // The slug is unique among live rows: if another live listing took it meanwhile, suffix it.
    const [clash] = await tx.select({ id: listings.id }).from(listings).where(and(eq(listings.slug, l.slug), isNull(listings.deletedAt), ne(listings.id, l.id))).limit(1);
    await tx
      .update(listings)
      .set({ deletedAt: null, updatedBy: session.userId, ...(clash ? { slug: `${l.slug}-r` } : {}) })
      .where(eq(listings.id, l.id));
    setAudit({ entityId: l.id, summary: `Restored listing ${l.code}` });
    return { id: l.id, siteTags: l.isPublished ? await siteTags(tx, l.id) : [] };
  },
);

export const duplicateListing = action(
  { module: 'listings', perm: 'create', input: idInput, audit: { action: 'create', entityType: 'listings' } },
  async ({ tx, session, input, setAudit }) => {
    const [l] = await tx.select().from(listings).where(and(eq(listings.id, input.id), isNull(listings.deletedAt))).limit(1);
    if (!l) throw new ActionError('Listing not found');
    const [p] = await tx.select().from(properties).where(eq(properties.id, l.propertyId));
    const { id: _pid, createdAt: _pc, updatedAt: _pu, ...propRest } = p!;
    void _pid; void _pc; void _pu;
    const [prop] = await tx
      .insert(properties)
      .values({ ...propRest, unitNumber: null, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: properties.id });
    const owners = await tx.select().from(propertyOwners).where(and(eq(propertyOwners.propertyId, p!.id), isNull(propertyOwners.deletedAt)));
    for (const o of owners) {
      await tx.insert(propertyOwners).values({
        organisationId: session.orgId, propertyId: prop!.id, contactId: o.contactId, relation: o.relation, isPrimary: o.isPrimary,
        createdBy: session.userId, updatedBy: session.userId,
      });
    }
    const code = await nextCode(tx, codeLetter(l.listingType, l.segment));
    const { id: _id, code: _c, slug: _s, createdAt: _ca, updatedAt: _ua, search: _se, ...rest } = l;
    void _id; void _c; void _s; void _ca; void _ua; void _se;
    const [row] = await tx
      .insert(listings)
      .values({
        ...rest,
        code,
        slug: listingSlug(l.title, code),
        propertyId: prop!.id,
        status: 'draft',
        isPublished: false,
        publishedAt: null,
        featured: false,
        verifiedAt: null,
        verifiedBy: null,
        viewCount: 0,
        enquiryCount: 0,
        shareCount: 0,
        visitCount: 0,
        previousPricePaise: null,
        priceChangedAt: null,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: listings.id, code: listings.code, title: listings.title });
    const media = await tx.select().from(listingMedia).where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt))).orderBy(asc(listingMedia.position));
    for (const m of media) {
      const { id: _mid, createdAt: _mc, updatedAt: _mu, ...mrest } = m;
      void _mid; void _mc; void _mu;
      await tx.insert(listingMedia).values({ ...mrest, listingId: row!.id, propertyId: prop!.id, createdBy: session.userId, updatedBy: session.userId });
    }
    setAudit({ entityId: row!.id, summary: `Duplicated ${l.code} as ${code}` });
    recompute(session, row!.id);
    return row!;
  },
);

// ---------------------------------------------------------------------------------------------
// media

async function mediaContext(tx: Tx, session: Session, listingId: string) {
  const l = await loadEditable(tx, session, listingId);
  return l;
}

export const reorderListingMedia = action(
  { module: 'listings', perm: 'edit', input: reorderMediaInput, tags: siteTagsOf },
  async ({ tx, session, input }) => {
    const l = await mediaContext(tx, session, input.listingId);
    const existing = await tx
      .select({ id: listingMedia.id })
      .from(listingMedia)
      .where(and(eq(listingMedia.listingId, l.id), inArray(listingMedia.id, input.orderedIds), isNull(listingMedia.deletedAt)));
    const valid = new Set(existing.map((e) => e.id));
    let pos = 0;
    for (const id of input.orderedIds) {
      if (!valid.has(id)) continue;
      await tx.update(listingMedia).set({ position: pos++, updatedBy: session.userId }).where(eq(listingMedia.id, id));
    }
    return { ok: true, media: await listingMediaItems(tx, l.id), siteTags: l.isPublished ? await siteTags(tx, l.id) : [] };
  },
);

export const setCoverMedia = action(
  { module: 'listings', perm: 'edit', input: mediaItemInput, tags: siteTagsOf },
  async ({ tx, session, input }) => {
    const l = await mediaContext(tx, session, input.listingId);
    const [m] = await tx.select({ id: listingMedia.id }).from(listingMedia).where(and(eq(listingMedia.id, input.listingMediaId), eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt)));
    if (!m) throw new ActionError('Photo not found');
    await tx.update(listingMedia).set({ isCover: false }).where(eq(listingMedia.listingId, l.id));
    await tx.update(listingMedia).set({ isCover: true, updatedBy: session.userId }).where(eq(listingMedia.id, m.id));
    await refreshReadiness(tx, l.id, l.segment);
    return { ok: true, media: await listingMediaItems(tx, l.id), siteTags: l.isPublished ? await siteTags(tx, l.id) : [] };
  },
);

export const setMediaRoomTag = action(
  { module: 'listings', perm: 'edit', input: roomTagInput },
  async ({ tx, session, input }) => {
    const l = await mediaContext(tx, session, input.listingId);
    const role = input.roomTag === 'floor_plan' ? 'floor_plan' : 'photo';
    await tx
      .update(listingMedia)
      .set({ roomTag: input.roomTag, role, updatedBy: session.userId })
      .where(and(eq(listingMedia.id, input.listingMediaId), eq(listingMedia.listingId, l.id)));
    await refreshReadiness(tx, l.id, l.segment);
    const [r] = await tx.select({ photoReadiness: listings.photoReadiness, photoReady: listings.photoReady }).from(listings).where(eq(listings.id, l.id));
    return { ok: true, ...r! };
  },
);

export const removeListingMedia = action(
  { module: 'listings', perm: 'edit', input: mediaItemInput.extend({ restore: idInput.shape.id.optional() }) },
  async ({ tx, session, input }) => {
    const l = await mediaContext(tx, session, input.listingId);
    const restoring = !!input.restore;
    const [m] = await tx
      .update(listingMedia)
      .set({ deletedAt: restoring ? null : new Date(), updatedBy: session.userId })
      .where(and(eq(listingMedia.id, input.listingMediaId), eq(listingMedia.listingId, l.id)))
      .returning({ id: listingMedia.id, isCover: listingMedia.isCover });
    if (!m) throw new ActionError('Photo not found');
    if (!restoring && m.isCover) {
      await tx.update(listingMedia).set({ isCover: false }).where(eq(listingMedia.id, m.id));
      const [next] = await tx
        .select({ id: listingMedia.id })
        .from(listingMedia)
        .where(and(eq(listingMedia.listingId, l.id), isNull(listingMedia.deletedAt), eq(listingMedia.role, 'photo')))
        .orderBy(asc(listingMedia.position))
        .limit(1);
      if (next) await tx.update(listingMedia).set({ isCover: true }).where(eq(listingMedia.id, next.id));
    }
    await refreshReadiness(tx, l.id, l.segment);
    return { ok: true, media: await listingMediaItems(tx, l.id) };
  },
);
