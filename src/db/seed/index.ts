// Seed entry. Later milestones add their own seeders (listings, leads, leases ...) after seedCore.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';
import { seedCore, truncateAll, DEMO_USERS } from './core';

export async function runSeed(url: string, demoPassword: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  try {
    await truncateAll(db);
    const core = await seedCore(db, demoPassword);
    return { core, users: DEMO_USERS.length };
  } finally {
    await client.end();
  }
}
