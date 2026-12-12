// Validates .env before `pnpm dev`. Prints friendly help instead of a stack trace.
import 'dotenv/config';
import { existsSync } from 'node:fs';
import postgres from 'postgres';

const problems: string[] = [];
if (!existsSync('.env') && !existsSync('.env.local')) problems.push('No .env file. Run: cp .env.example .env');

const required: Record<string, string> = {
  DATABASE_URL: 'owner connection used for migrations, seed and jobs',
  DATABASE_URL_APP: 'runtime connection as app_user (RLS enforced)',
  AUTH_SECRET: 'session signing secret, 32+ characters',
};
for (const [k, why] of Object.entries(required)) {
  if (!process.env[k]) problems.push(`${k} is missing (${why})`);
}
if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length < 32) problems.push('AUTH_SECRET must be at least 32 characters');
if (process.env.NODE_ENV === 'production' && !process.env.DATA_ENCRYPTION_KEY) problems.push('DATA_ENCRYPTION_KEY is required in production (openssl rand -hex 32)');
if (process.env.REALTIME_ADAPTER === 'supabase') {
  for (const k of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    if (!process.env[k]) problems.push(`${k} is needed when REALTIME_ADAPTER=supabase (see \`supabase status\`)`);
  }
}
if (process.env.LIVE_MODE === 'true') {
  console.warn('\n  LIVE_MODE=true: real adapters with keys set WILL contact real services.\n');
}

async function checkDb(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) return;
  const sql = postgres(url, { max: 1, connect_timeout: 3, onnotice: () => {} });
  try {
    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from pg_tables where schemaname = 'public'`;
    if (!row || row.n === 0) problems.push('Database has no tables. Run: pnpm db:reset && pnpm db:seed');
  } catch (err) {
    problems.push(
      `Cannot reach Postgres at DATABASE_URL (${(err as Error).message}). Start it (\`supabase start\` or your local Postgres) and retry.`,
    );
  } finally {
    await sql.end({ timeout: 1 });
  }
}

await checkDb();
if (problems.length) {
  console.error('\n  Pranjal OS cannot start yet:\n');
  for (const p of problems) console.error(`   - ${p}`);
  console.error('');
  process.exit(1);
}
console.log('  env ok');
