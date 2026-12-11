import 'server-only';
import { sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type DB = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];

const globalForDb = globalThis as unknown as { __appSql?: postgres.Sql; __ownerSql?: postgres.Sql };

function appUrl(): string {
  const url = process.env.DATABASE_URL_APP;
  if (!url) throw new Error('DATABASE_URL_APP is not set. Copy .env.example to .env');
  return url;
}

/** Runtime pool. Connects as app_user, so RLS always applies. */
const appSql = (globalForDb.__appSql ??= postgres(appUrl(), { max: 10, prepare: false, onnotice: () => {} }));
export const db: DB = drizzle(appSql, { schema, casing: 'snake_case' });

/**
 * Owner pool. Bypasses RLS. Only for: auth lookups before an org is known, migrations, seed, jobs that span orgs.
 * Never import this in module code; the import is allowed only in src/lib/auth, src/lib/jobs and src/db/seed.
 */
export function ownerDb(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  globalForDb.__ownerSql ??= postgres(url, { max: 4, prepare: false, onnotice: () => {} });
  return drizzle(globalForDb.__ownerSql, { schema, casing: 'snake_case' });
}

export interface OrgContext {
  orgId: string;
  userId?: string | null;
}

/** Runs fn in a transaction with app.org_id / app.user_id set, so every query is tenant scoped by RLS. */
export async function withOrg<T>(ctx: OrgContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.org_id', ${ctx.orgId}, true), set_config('app.user_id', ${ctx.userId ?? ''}, true)`,
    );
    return fn(tx);
  });
}
