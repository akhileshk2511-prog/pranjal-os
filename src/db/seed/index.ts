// Seed entry. Later milestones add their own seeders (listings, leads, leases ...) after seedCore.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';
import { seedCore, truncateAll, DEMO_USERS } from './core';
import { seedPms } from './pms';
import { seedRequirements } from './requirements';
import { seedContent } from './content';

export async function runSeed(url: string, demoPassword: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  try {
    await truncateAll(db);
    const core = await seedCore(db, demoPassword);
    const pms = await seedPms(db, core);
    // M2 matching demo: keep this last (needs listings from the PMS seed).
    const requirements = await seedRequirements(db, core);
    const content = await seedContent(db, core.orgId); // M3 area guides
    return { core, users: DEMO_USERS.length, pms, requirements, content };
  } finally {
    await client.end();
  }
}
