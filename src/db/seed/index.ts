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
    const leaseSeed = await (await import('./leases')).seedLeases(db, core); // M9 lane A: 40 leases, rent schedules, deposit ledgers
    console.log(`leases seed: ${JSON.stringify(leaseSeed)}`);
    const opsSeed = await (await import('./property-ops')).seedPropertyOps(db, core); // M9 lane B: keys, inspections, maintenance (after leases)
    console.log(`property ops seed: ${JSON.stringify(opsSeed)}`);
    const projectSeed = await (await import('./projects')).seedProjects(db, core); // M10 lane C: towers, 500 units, holds, deals and offers
    console.log(`projects seed: ${JSON.stringify(projectSeed)}`);
    const bookingSeed = await (await import('./bookings')).seedBookings(db, core); // M10 lane D: pricing, plans, bookings, demands, payments, commissions, expenses (after projects)
    console.log(`bookings seed: ${JSON.stringify(bookingSeed)}`);
    console.log(`workflows seed: ${JSON.stringify(await (await import('./workflows')).seedWorkflows(db, core))}`); // M11 lane A: segments with members, automations, run history
    console.log(`marketing seed: ${JSON.stringify(await (await import('./marketing')).seedMarketing(db, core))}`); // M11 lane B: UTM journeys, ad spend, ads consent, audience, conversions, budgets, NPS, referrals (after bookings)
    console.log(`cms seed: ${JSON.stringify(await (await import('./cms')).seedCms(db, core))}`); // M12 lane C: forms, builder pages with versions, redirects
    console.log(`blog seed: ${JSON.stringify(await (await import('./blog')).seedBlog(db, core))}`); // M12 lane D: 8 placeholder posts and guides, categories, blog cover media
    console.log(`portal seed: ${JSON.stringify(await (await import('./portal')).seedPortal(db, core))}`); // M13 lane A: owner portal users, feedback shared with owners
    console.log(`portal partners seed: ${JSON.stringify(await (await import('./portal-partners')).seedPortalPartners(db, core))}`); // M13 lane B: partner portal, co-broke listings, registrations, payouts, shortlists
    await db.execute((await import('drizzle-orm')).sql`select refresh_rollups(0)`); // M14 lane C: dashboards read fresh rollups straight after a seed
    return { templates: templateSeed, messaging: messagingSeed, visits: visitSeed, calls: callSeed, core, users: DEMO_USERS.length, pipelines: Object.keys(pipelines.pipelines).length, pms, requirements, content, leads: leadSeed, campaigns: campaignSeed };
  } finally {
    await client.end();
  }
}
