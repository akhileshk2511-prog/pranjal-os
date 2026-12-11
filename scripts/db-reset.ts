// Drops and recreates the public schema, then applies every migration in journal order.
// Usage: pnpm db:reset   (uses DATABASE_URL, the owner connection)
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env');

const dir = join(process.cwd(), 'src/db/migrations');
const journal = JSON.parse(readFileSync(join(dir, 'meta/_journal.json'), 'utf8')) as {
  entries: { tag: string }[];
};

const sql = postgres(url, { onnotice: () => {}, max: 1 });
const t0 = Date.now();
await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
await sql.unsafe('DROP SCHEMA IF EXISTS pgboss CASCADE;');
for (const e of journal.entries) {
  const text = readFileSync(join(dir, `${e.tag}.sql`), 'utf8');
  for (const stmt of text.split('--> statement-breakpoint')) {
    if (stmt.trim()) await sql.unsafe(stmt);
  }
  console.log(`applied ${e.tag}`);
}
await sql.end();
console.log(`db:reset done in ${Date.now() - t0} ms`);
