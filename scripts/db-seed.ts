// pnpm db:seed. Uses the owner connection (DATABASE_URL), which bypasses RLS. Idempotent: empties all tables first.
import 'dotenv/config';
import { runSeed } from '../src/db/seed';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env');
const password = process.env.SEED_DEMO_PASSWORD;
if (!password) throw new Error('SEED_DEMO_PASSWORD is not set. Copy .env.example to .env');
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed demo data in production');

const t0 = Date.now();
const { core, users } = await runSeed(url, password);
console.log(`db:seed done in ${Date.now() - t0} ms: org ${core.orgId}, ${users} users, ${Object.keys(core.marketIds).length} micro-markets`);
