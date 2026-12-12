// Seed entry. Later milestones add their own seeders (listings, leads, leases ...) after seedCore.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';
import { seedCore, truncateAll, DEMO_USERS } from './core';
import { seedPms } from './pms';
import { seedPipelines } from './pipelines';
import { seedRequirements } from './requirements';
import { seedContent } from './content';
import { seedLeads } from './leads';
import { seedCampaigns } from './campaigns';
import { seedCalls } from './calls';
import { seedVisits } from './visits';
import { seedMessaging } from './messaging';
import { seedTemplates } from './templates';

export async function runSeed(url: string, demoPassword: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema, casing: 'snake_case' });
  try {
    await truncateAll(db);
    const core = await seedCore(db, demoPassword);
    const pipelines = await seedPipelines(db, core.orgId); // M4: before any lead seed
    const pms = await seedPms(db, core);
    // M2 matching demo: keep this last (needs listings from the PMS seed).
    const requirements = await seedRequirements(db, core);
    const content = await seedContent(db, core.orgId); // M3 area guides
    const leadSeed = await seedLeads(db, core); // M4: 600 leads with timelines (needs listings + pipelines)
    const campaignSeed = await seedCampaigns(db, core); // M5: demo campaigns (needs leads + projects)
    const callSeed = await seedCalls(db, core); // M6: dispositions, call logs with recordings, 2 calling lists
    const visitSeed = await seedVisits(db, core); // M8: site visits, feedback, today's routes, reminders
    const messagingSeed = await seedMessaging(db, core); // M7: unified inbox conversations, canned replies, WhatsApp templates
    const templateSeed = await seedTemplates(db, core); // M7 lane B: share/broadcast/email templates, marketing consent, tags
    return { templates: templateSeed, messaging: messagingSeed, visits: visitSeed, calls: callSeed, core, users: DEMO_USERS.length, pipelines: Object.keys(pipelines.pipelines).length, pms, requirements, content, leads: leadSeed, campaigns: campaignSeed };
  } finally {
    await client.end();
  }
}
