// Root tenant table. Kept in its own file so column helpers can reference it without import cycles.
import { sql } from 'drizzle-orm';
import { jsonb, pgTable, text, timestamp, uuid, uniqueIndex } from 'drizzle-orm/pg-core';
import { orgStatus } from './enums';

export const organisations = pgTable(
  'organisations',
  {
    id: uuid().primaryKey().default(sql`uuid_generate_v7()`),
    name: text().notNull(),
    slug: text().notNull(),
    legalName: text(),
    gstin: text(),
    reraNumber: text(),
    status: orgStatus().notNull().default('active'),
    plan: text().notNull().default('standard'),
    timezone: text().notNull().default('Asia/Kolkata'),
    defaultLocale: text().notNull().default('en'),
    branding: jsonb().$type<{ logoMediaId?: string; iconMediaId?: string; primary?: string; accent?: string }>().notNull().default({}),
    settings: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('organisations_slug_uq').on(t.slug)],
);
