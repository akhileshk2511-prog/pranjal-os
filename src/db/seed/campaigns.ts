// M5 seed: 8 demo campaigns with tracking numbers (mock pool +91 22 6900 XXXX), tracking emails
// (leads+{code}@inbound.local), input channels, SMS keywords and an embedded form key. Attaches a share of the seeded
// leads to campaigns by source so lists and cost per lead have numbers. All names are demo data.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { campaigns, campaignChannels, leadSources, leads, projects, smsShortCodes, trackingEmails, trackingNumbers } = schema;
type Kind = (typeof campaigns.$inferInsert)['kind'];
type Status = (typeof campaigns.$inferInsert)['status'];
type Category = (typeof leadSources.$inferInsert)['category'];

interface Spec {
  name: string;
  code: string;
  kind: Kind;
  status: Status;
  project?: string;
  markets: string[];
  budget: number; // rupees
  start: string;
  end?: string;
  channels: { key: string; ref?: string; sub?: string }[];
  numbers: string[];
  emails: { parser?: string }[];
  keywords: string[];
  leadSource?: string;
  leadCount?: number;
}

const SPECS: Spec[] = [
  { name: 'Lokhandwala rentals Meta', code: 'lokhandwala-rentals-meta', kind: 'umbrella', status: 'active', markets: ['lokhandwala'], budget: 150_000, start: '2026-10-01',
    channels: [{ key: 'meta_lead_ads', ref: 'demo-meta-form-1001', sub: 'Rentals carousel' }], numbers: ['Meta ad call button'], emails: [{}], keywords: [], leadSource: 'meta_lead_ads', leadCount: 40 },
  { name: 'Skyline project hoarding', code: 'skyline-hoarding', kind: 'project', status: 'active', project: 'Sample Skyline', markets: ['oshiwara'], budget: 450_000, start: '2026-09-15',
    channels: [{ key: 'walk_in', sub: 'Site office' }], numbers: ['Link Road hoarding', 'Oshiwara station hoarding'], emails: [], keywords: ['SKYLINE'], leadSource: 'inbound_call', leadCount: 25 },
  { name: 'Bayfront Towers launch Google', code: 'bayfront-launch-google', kind: 'project', status: 'active', project: 'Demo Bayfront', markets: ['versova'], budget: 300_000, start: '2026-11-01',
    channels: [{ key: 'google_ads', ref: 'demo-google-form-77', sub: 'Search, brand and project terms' }], numbers: ['Google call extension'], emails: [], keywords: ['BAYFRONT'], leadSource: 'google_ads', leadCount: 20 },
  { name: 'Oshiwara resale portals', code: 'oshiwara-resale-portals', kind: 'umbrella', status: 'active', markets: ['oshiwara', 'veera-desai-road'], budget: 90_000, start: '2026-08-01',
    channels: [{ key: '99acres', ref: 'demo-99-acct' }, { key: 'magicbricks', ref: 'demo-mb-acct' }], numbers: [], emails: [{ parser: '99acres' }, { parser: 'magicbricks' }], keywords: [], leadSource: '99acres', leadCount: 30 },
  { name: 'Versova sea view rentals Instagram', code: 'versova-rentals-ig', kind: 'umbrella', status: 'active', markets: ['versova', 'yari-road'], budget: 60_000, start: '2026-10-15',
    channels: [{ key: 'instagram', ref: 'SEAVIEW' }, { key: 'click_to_whatsapp', ref: 'demo-ctwa-55' }], numbers: [], emails: [], keywords: [], leadSource: 'instagram', leadCount: 15 },
  { name: 'Andheri West website forms', code: 'andheri-web-forms', kind: 'brand', status: 'active', markets: ['andheri-west'], budget: 0, start: '2026-07-01',
    channels: [{ key: 'website' }, { key: 'website_embed', sub: 'Partner blog sidebar' }], numbers: [], emails: [{}], keywords: [], leadSource: 'website', leadCount: 30 },
  { name: 'Four Bungalows NRI investors', code: 'four-bungalows-nri', kind: 'umbrella', status: 'paused', markets: ['four-bungalows', 'seven-bungalows'], budget: 120_000, start: '2026-09-01',
    channels: [{ key: 'meta_lead_ads', ref: 'demo-meta-form-2002', sub: 'Gulf audience' }], numbers: ['NRI desk line'], emails: [], keywords: [], leadSource: 'meta_lead_ads', leadCount: 12 },
  { name: 'Diwali open house 2026', code: 'diwali-open-house-2026', kind: 'brand', status: 'ended', markets: ['lokhandwala', 'oshiwara', 'versova'], budget: 80_000, start: '2026-10-20', end: '2026-11-10',
    channels: [{ key: 'walk_in', sub: 'Lokhandwala branch' }], numbers: ['Newspaper insert'], emails: [], keywords: ['DIWALI'], leadSource: 'walk_in', leadCount: 10 },
];

const CATEGORY: Record<string, Category> = {
  meta_lead_ads: 'social_ads', click_to_whatsapp: 'social_ads', google_ads: 'search_ads', '99acres': 'portal', magicbricks: 'portal',
  instagram: 'messaging', website: 'website', website_embed: 'website', walk_in: 'walk_in', inbound_call: 'phone', tracking_email: 'email',
};

export async function seedCampaigns(db: SeedDb, core: CoreSeedResult) {
  const orgId = core.orgId;
  const owner = core.userIds.meghna ?? null;
  const sources = new Map((await db.select({ id: leadSources.id, key: leadSources.key }).from(leadSources).where(eq(leadSources.organisationId, orgId))).map((s) => [s.key, s.id]));
  const sourceId = async (key: string): Promise<string> => {
    const have = sources.get(key);
    if (have) return have;
    const name = key === 'website_embed' ? 'Embedded form' : key === 'tracking_email' ? 'Tracking email' : key.replaceAll('_', ' ');
    const [r] = await db
      .insert(leadSources)
      .values({ organisationId: orgId, key, name: name.charAt(0).toUpperCase() + name.slice(1), category: CATEGORY[key] ?? 'manual' })
      .returning({ id: leadSources.id });
    sources.set(key, r!.id);
    return r!.id;
  };
  const projectRows = await db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.organisationId, orgId));

  let numberSeq = 1;
  const counts = { campaigns: 0, numbers: 0, emails: 0, channels: 0, keywords: 0, leads: 0 };
  for (const s of SPECS) {
    const projectId = s.project ? (projectRows.find((p) => p.name.startsWith(s.project!))?.id ?? null) : null;
    const [c] = await db
      .insert(campaigns)
      .values({
        organisationId: orgId, name: s.name, code: s.code, kind: projectId || s.kind !== 'project' ? s.kind : 'umbrella', status: s.status, projectId,
        microMarketIds: s.markets.map((m) => core.marketIds[m]).filter((x): x is string => !!x), ownerUserId: owner,
        startDate: s.start, endDate: s.end ?? null, budgetPaise: s.budget ? s.budget * 100 : null, wizardStep: 6,
        description: 'Demo campaign from the seed.', createdBy: owner, updatedBy: owner,
      })
      .returning({ id: campaigns.id });
    const campaignId = c!.id;
    counts.campaigns++;

    for (const ch of s.channels) {
      const externalRef = ch.key === 'website_embed' ? 'fk_demoAndheriWeb01' : (ch.ref ?? null);
      const config = ch.key === 'website_embed' ? { allowedOrigins: ['https://www.example.com', 'http://localhost:3000'] } : {};
      await db.insert(campaignChannels).values({ organisationId: orgId, campaignId, sourceId: await sourceId(ch.key), subSource: ch.sub ?? null, externalRef, config, createdBy: owner, updatedBy: owner });
      counts.channels++;
    }
    for (const label of s.numbers) {
      const d = String(numberSeq++).padStart(4, '0');
      await db.insert(trackingNumbers).values({
        organisationId: orgId, campaignId, sourceId: await sourceId('inbound_call'), provider: 'mock', number: `+91 22 6900 ${d}`, label, createdBy: owner, updatedBy: owner,
      });
      counts.numbers++;
    }
    for (const [i, e] of s.emails.entries()) {
      const tag = e.parser ? `${s.code}-${e.parser}` : i ? `${s.code}-${i}` : s.code;
      await db.insert(trackingEmails).values({
        organisationId: orgId, campaignId, sourceId: await sourceId(e.parser ?? 'tracking_email'), address: `leads+${tag}@inbound.local`, parser: e.parser ?? null, createdBy: owner, updatedBy: owner,
      });
      counts.emails++;
    }
    for (const kw of s.keywords) {
      await db.insert(smsShortCodes).values({ organisationId: orgId, campaignId, shortCode: '56161', keyword: kw, createdBy: owner, updatedBy: owner });
      counts.keywords++;
    }
    if (s.leadSource && s.leadCount) {
      const src = sources.get(s.leadSource);
      if (src) {
        const pick = await db
          .select({ id: leads.id })
          .from(leads)
          .where(and(eq(leads.organisationId, orgId), eq(leads.sourceId, src), isNull(leads.campaignId), isNull(leads.deletedAt)))
          .orderBy(sql`random()`)
          .limit(s.leadCount);
        if (pick.length) {
          await db.update(leads).set({ campaignId }).where(inArray(leads.id, pick.map((p) => p.id)));
          counts.leads += pick.length;
        }
      }
    }
  }
  return counts;
}
