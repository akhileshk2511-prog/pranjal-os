// Server side of imports: file storage, committers per entity, and the batch runner used by the worker.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { withOrg, type Tx } from '@/db/client';
import { buildings, contacts, imports, listings, microMarkets, properties, propertyOwners } from '@/db/schema';
import { storage } from '@/integrations/storage';
import { publish, topics } from '@/lib/realtime/server';
import { codeLetter, deriveAreas, formatCode, generateTitle, listingSlug, pricePerSqftPaise } from '@/modules/listings/service';
import type { ListingType, PropertyType } from '@/modules/listings/constants';
import { enqueueMatchRecompute } from '@/modules/matching/jobs';
import { parseFile, validateRows } from './parse';
import { specFor, type ImportEntity } from './specs';
import type { ListingImportRow } from './targets/listings-spec';
import type { OwnerImportRow } from './targets/owners-spec';
import { commitLeads } from './targets/leads-commit';
import type { ImportProgress, Mapping, RowError } from './types';

export const BATCH_SIZE = 100;
const MAX_STORED_ERRORS = 5000;

const fileKey = (orgId: string, importId: string, name: string) =>
  `imports/${orgId}/${importId}.${(name.split('.').pop() ?? 'csv').toLowerCase()}`;

export async function storeImportFile(orgId: string, importId: string, name: string, body: Buffer): Promise<string> {
  const key = fileKey(orgId, importId, name);
  await storage().put('private-docs', key, body, { contentType: 'application/octet-stream' });
  return key;
}

export async function loadImportFile(key: string): Promise<ArrayBuffer> {
  const obj = await storage().get('private-docs', key);
  if (!obj) throw new Error('The uploaded file is no longer available. Upload it again.');
  return obj.body.buffer.slice(obj.body.byteOffset, obj.body.byteOffset + obj.body.byteLength) as ArrayBuffer;
}

export interface CommitContext {
  orgId: string;
  userId: string;
  dryRun: boolean;
}

export interface CommitResult {
  created: number;
  updated: number;
  errors: RowError[];
  /** ids to recompute matches for after commit */
  listingIds: string[];
}

type Committer<R> = (tx: Tx, rows: { line: number; data: R }[], ctx: CommitContext) => Promise<CommitResult>;

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

// -------------------------------------------------------------------------------------------- listings

const commitListings: Committer<ListingImportRow> = async (tx, rows, ctx) => {
  const res: CommitResult = { created: 0, updated: 0, errors: [], listingIds: [] };
  const mms = await tx
    .select({ id: microMarkets.id, name: microMarkets.name, slug: microMarkets.slug, parentId: microMarkets.parentId })
    .from(microMarkets)
    .where(isNull(microMarkets.deletedAt));
  const byName = new Map<string, (typeof mms)[number]>();
  for (const m of mms) {
    byName.set(key(m.name), m);
    byName.set(key(m.slug), m);
  }
  const parentName = new Map(mms.map((m) => [m.id, m.name]));
  const bl = await tx.select({ id: buildings.id, name: buildings.name, slug: buildings.slug }).from(buildings).where(isNull(buildings.deletedAt));
  const buildingBy = new Map<string, string>();
  for (const b of bl) {
    buildingBy.set(key(b.name), b.id);
    buildingBy.set(key(b.slug), b.id);
  }

  // Same counter and lock as the listing form (lane X), so codes never collide.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(app_org_id()::text || ':listing_code'))`);
  const [mx] = await tx
    .select({ n: sql<number | null>`max((substring(${listings.code} from '^PP-[A-Z]-([0-9]+)$'))::int)` })
    .from(listings);
  let counter = Math.max(1000, Number(mx?.n ?? 0));

  const ownerCache = new Map<string, string>();
  for (const { line, data: r } of rows) {
    const mm = byName.get(key(r.microMarket));
    if (!mm) {
      res.errors.push({ row: line, error: `Area: "${r.microMarket}" is not a known area. Add it in settings or use one of: ${mms.slice(0, 6).map((m) => m.name).join(', ')}` });
      continue;
    }
    const buildingId = r.building ? (buildingBy.get(key(r.building)) ?? null) : null;
    if (r.building && !buildingId && !ctx.dryRun) {
      // Unknown building names are kept in notes rather than inventing building records.
      r.internalNotes = [r.internalNotes, `Building from import: ${r.building}`].filter(Boolean).join('\n');
    }
    if (ctx.dryRun) {
      res.created++;
      continue;
    }
    const type = r.listingType as ListingType;
    const ptype = r.propertyType as PropertyType;
    const areas = deriveAreas({ carpet: r.carpetSqft ?? null, builtUp: r.builtUpSqft ?? null });

    let ownerId: string | null = null;
    if (r.ownerPhone) {
      ownerId = ownerCache.get(r.ownerPhone) ?? null;
      if (!ownerId) {
        const ten = r.ownerPhone.slice(-10);
        const [c] = await tx.select({ id: contacts.id, roles: contacts.roles }).from(contacts).where(and(eq(contacts.phoneNormalized, ten), isNull(contacts.deletedAt))).limit(1);
        const role = type === 'rent' || type === 'lease' ? 'landlord' : 'owner';
        if (c) {
          ownerId = c.id;
          if (!c.roles.includes(role)) await tx.update(contacts).set({ roles: [...c.roles, role], updatedBy: ctx.userId }).where(eq(contacts.id, c.id));
        } else {
          const [n] = await tx
            .insert(contacts)
            .values({
              organisationId: ctx.orgId, fullName: r.ownerName ?? 'Owner (from import)', primaryPhone: r.ownerPhone, phoneNormalized: ten,
              roles: [role], createdBy: ctx.userId, updatedBy: ctx.userId,
            })
            .returning({ id: contacts.id });
          ownerId = n!.id;
        }
        ownerCache.set(r.ownerPhone, ownerId);
      }
    }

    const [prop] = await tx
      .insert(properties)
      .values({
        organisationId: ctx.orgId, microMarketId: mm.id, buildingId, propertyType: ptype, segment: r.segment, bhk: r.bhk ?? null,
        carpetSqft: areas.carpet, builtUpSqft: areas.builtUp, superBuiltUpSqft: areas.superBuiltUp, floorNumber: r.floor ?? null,
        totalFloors: r.totalFloors ?? null, furnishing: (r.furnishing ?? null) as never, coveredParking: r.parking ?? 0,
        maintenancePaiseMonthly: r.maintenance ?? null, createdBy: ctx.userId, updatedBy: ctx.userId,
      })
      .returning({ id: properties.id });
    if (ownerId) {
      await tx.insert(propertyOwners).values({ organisationId: ctx.orgId, propertyId: prop!.id, contactId: ownerId, isPrimary: true, createdBy: ctx.userId, updatedBy: ctx.userId });
    }
    const code = formatCode(codeLetter(type, r.segment), ++counter);
    const title =
      r.title ??
      generateTitle({ type, propertyType: ptype, bhk: r.bhk, carpetSqft: areas.carpet, microMarket: mm.name, parentArea: mm.parentId ? parentName.get(mm.parentId) : null });
    const [l] = await tx
      .insert(listings)
      .values({
        organisationId: ctx.orgId, code, slug: listingSlug(title, code), propertyId: prop!.id, listingType: type,
        status: (r.status ?? 'draft') as never, title, titleIsAi: !r.title, description: r.description ?? null,
        pricePaise: r.price ?? null, rentPaiseMonthly: r.rent ?? null, depositPaise: r.deposit ?? null,
        pricePerSqftPaise: pricePerSqftPaise({ type, pricePaise: r.price, rentPaise: r.rent, carpetSqft: areas.carpet }),
        availableFrom: r.availableFrom ?? null, agentUserId: ctx.userId, microMarketId: mm.id, buildingId, propertyType: ptype,
        segment: r.segment, bhk: r.bhk ?? null, carpetSqft: areas.carpet, furnishing: (r.furnishing ?? null) as never,
        floorNumber: r.floor ?? null, parkingCount: r.parking ?? 0, internalNotes: r.internalNotes ?? null,
        createdBy: ctx.userId, updatedBy: ctx.userId,
      })
      .returning({ id: listings.id });
    res.created++;
    res.listingIds.push(l!.id);
  }
  return res;
};

// -------------------------------------------------------------------------------------------- owners

const commitOwners: Committer<OwnerImportRow> = async (tx, rows, ctx) => {
  const res: CommitResult = { created: 0, updated: 0, errors: [], listingIds: [] };
  const tens = [...new Set(rows.map((r) => r.data.phone.slice(-10)))];
  const existing = tens.length
    ? await tx
        .select({ id: contacts.id, ten: contacts.phoneNormalized, roles: contacts.roles })
        .from(contacts)
        .where(and(inArray(contacts.phoneNormalized, tens), isNull(contacts.deletedAt)))
    : [];
  const byTen = new Map(existing.map((c) => [c.ten!, c]));
  const seenInFile = new Set<string>();
  for (const { line, data: r } of rows) {
    const ten = r.phone.slice(-10);
    if (seenInFile.has(ten)) {
      res.errors.push({ row: line, error: `Mobile: ${r.phone} appears more than once in this file` });
      continue;
    }
    seenInFile.add(ten);
    const role = r.role ?? 'owner';
    const found = byTen.get(ten);
    if (ctx.dryRun) {
      if (found) res.updated++;
      else res.created++;
      continue;
    }
    if (found) {
      await tx
        .update(contacts)
        .set({
          roles: found.roles.includes(role) ? found.roles : [...found.roles, role],
          ...(r.email ? { primaryEmail: r.email } : {}),
          updatedBy: ctx.userId,
        })
        .where(eq(contacts.id, found.id));
      res.updated++;
    } else {
      const [first, ...rest] = r.fullName.split(/\s+/);
      await tx.insert(contacts).values({
        organisationId: ctx.orgId, fullName: r.fullName, firstName: first ?? null, lastName: rest.join(' ') || null,
        primaryPhone: r.phone, phoneNormalized: ten, primaryEmail: r.email ?? null, altPhones: r.altPhone ? [r.altPhone] : [],
        roles: [role], language: r.language ?? null, notes: r.notes ?? null,
        address: r.locality ? { locality: r.locality, city: 'Mumbai' } : null, createdBy: ctx.userId, updatedBy: ctx.userId,
      });
      res.created++;
    }
  }
  return res;
};

const COMMITTERS: Record<ImportEntity, Committer<never>> = {
  listings: commitListings as Committer<never>,
  owners: commitOwners as Committer<never>,
  leads: commitLeads as Committer<never>,
};

// -------------------------------------------------------------------------------------------- runner

export const DRY_RUN_FLAG = '__dryRun';
export const FILE_FLAG = '__file';
export const NAME_FLAG = '__name';

async function progress(userId: string, p: ImportProgress): Promise<void> {
  await publish(topics.user(userId), 'import.progress', p);
}

/**
 * Runs an import end to end: parse, validate, commit in batches of 100 (each batch its own transaction,
 * so a failure keeps earlier batches), progress over realtime, and a final toast.
 */
export async function runImport(orgId: string, userId: string, importId: string): Promise<ImportProgress> {
  const [job] = await withOrg({ orgId, userId }, (tx) => tx.select().from(imports).where(eq(imports.id, importId)));
  if (!job) throw new Error(`Import ${importId} not found`);
  const entity = job.entity as ImportEntity;
  const spec = specFor(entity);
  const mapping: Mapping = job.mapping;
  const dryRun = mapping[DRY_RUN_FLAG] === 'true';
  const state: ImportProgress = { importId, status: 'running', dryRun, total: 0, processed: 0, created: 0, updated: 0, errors: 0 };
  const errors: RowError[] = [];
  const setRow = (patch: Partial<typeof imports.$inferInsert>) =>
    withOrg({ orgId, userId }, (tx) => tx.update(imports).set({ ...patch, updatedBy: userId }).where(eq(imports.id, importId)));

  try {
    const sheet = await parseFile(mapping[NAME_FLAG] ?? 'file.csv', await loadImportFile(mapping[FILE_FLAG]!));
    state.total = sheet.rows.length;
    await setRow({ status: 'running', totalRows: state.total, processedRows: 0, createdRows: 0, updatedRows: 0, errorRows: [] });
    await progress(userId, state);

    const checked = validateRows(spec, sheet, mapping);
    for (let i = 0; i < checked.length; i += BATCH_SIZE) {
      const batch = checked.slice(i, i + BATCH_SIZE);
      const good: { line: number; data: never }[] = [];
      for (const r of batch) {
        if (r.ok) good.push({ line: r.line, data: r.data as never });
        else errors.push({ row: r.line, error: r.error });
      }
      const out = await withOrg({ orgId, userId }, (tx) => COMMITTERS[entity](tx, good, { orgId, userId, dryRun }));
      errors.push(...out.errors);
      state.created += out.created;
      state.updated += out.updated;
      state.processed += batch.length;
      state.errors = errors.length;
      for (const id of out.listingIds) await enqueueMatchRecompute('listing', id, orgId);
      await setRow({
        processedRows: state.processed,
        createdRows: state.created,
        updatedRows: state.updated,
        errorRows: errors.slice(0, MAX_STORED_ERRORS),
      });
      await progress(userId, state);
    }
    state.status = 'succeeded';
    await setRow({ status: 'succeeded' });
  } catch (err) {
    state.status = 'failed';
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : null;
    const msg = err instanceof Error ? (cause ?? (err.message.startsWith('Failed query') ? 'database error' : err.message)) : 'unknown error';
    console.error('[import.run]', importId, err);
    errors.push({ row: 0, error: `Import stopped after ${state.processed} rows: ${msg}` });
    state.errors = errors.length;
    await setRow({ status: 'failed', errorRows: errors.slice(0, MAX_STORED_ERRORS) });
  }
  await progress(userId, state);
  const noun = spec.label.toLowerCase();
  await publish(topics.user(userId), 'toast', {
    title:
      state.status === 'failed'
        ? `Import of ${noun} failed`
        : dryRun
          ? `Dry run done: ${state.created + state.updated} of ${state.total} rows would import`
          : `Imported ${state.created} new ${noun}${state.updated ? `, updated ${state.updated}` : ''}`,
    description: state.errors ? `${state.errors} rows need fixing. Download the error report from the import window.` : undefined,
    tone: state.status === 'failed' ? 'error' : state.errors ? 'warning' : 'success',
  });
  return state;
}

