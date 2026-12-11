// Shared column helpers. Every tenant table spreads tenantColumns().
import { sql } from 'drizzle-orm';
import { bigint, customType, numeric, timestamp, uuid } from 'drizzle-orm/pg-core';
import { organisations } from './_organisations';

/** Postgres full-text vector. Always used as a STORED generated column. */
export const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

/**
 * PostGIS geography(Point, 4326). Not used in table definitions: geo columns are added by the
 * conditional migration 0002_geo.sql only when PostGIS is installed (see data-model.md, "Geo").
 * Exported for typed raw queries.
 */
export const geographyPoint = customType<{ data: { lng: number; lat: number }; driverData: string }>({
  dataType() {
    return 'geography(Point,4326)';
  },
  toDriver(v) {
    return `SRID=4326;POINT(${v.lng} ${v.lat})`;
  },
});

/** UUID v7 primary key (time ordered). uuid_generate_v7() is created in migration 0000_extensions. */
export const pk = () => uuid().primaryKey().default(sql`uuid_generate_v7()`);

/** Money in paise, stored as bigint. JS number is safe up to ₹90 lakh crore. */
export const paise = () => bigint({ mode: 'number' });

export const tstz = () => timestamp({ withTimezone: true });

/** Area in square feet. */
export const sqft = () => numeric({ precision: 10, scale: 2, mode: 'number' });

/** Latitude and longitude kept as plain numerics so the no-PostGIS fallback works. */
export const latLng = () => ({
  lat: numeric({ precision: 9, scale: 6, mode: 'number' }),
  lng: numeric({ precision: 9, scale: 6, mode: 'number' }),
});

export const auditColumns = () => ({
  createdAt: tstz().notNull().defaultNow(),
  updatedAt: tstz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  createdBy: uuid(),
  updatedBy: uuid(),
  deletedAt: tstz(),
});

export const orgRef = () =>
  uuid()
    .notNull()
    .references(() => organisations.id, { onDelete: 'cascade' });

/** id + organisation_id + audit columns + soft delete. */
export const tenantColumns = () => ({
  id: pk(),
  organisationId: orgRef(),
  ...auditColumns(),
});

/** For append-only tables (audit log, ledger, events): no update or soft delete columns. */
export const appendOnlyColumns = () => ({
  id: pk(),
  organisationId: orgRef(),
  createdAt: tstz().notNull().defaultNow(),
  createdBy: uuid(),
});

/** Partial index predicate for live rows. */
export const live = sql`deleted_at is null`;
