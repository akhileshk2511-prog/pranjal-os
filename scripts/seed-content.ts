// Re-run only the M3 content seed (area guides) against DATABASE_URL without truncating anything.
// Usage: pnpm seed:content
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';
import { seedContent } from '@/db/seed/content';

const client = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
const db = drizzle(client, { schema, casing: 'snake_case' });
const slug = process.env.SITE_ORG_SLUG ?? 'pranjal-properties';
const [org] = await db.select({ id: schema.organisations.id }).from(schema.organisations).where(eq(schema.organisations.slug, slug));
if (!org) throw new Error(`org ${slug} not found`);
console.log(await seedContent(db, org.id));
await client.end();
