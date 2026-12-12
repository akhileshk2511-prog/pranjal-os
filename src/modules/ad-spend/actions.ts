'use server';
// Ad spend (F11.6): CSV import, a pull from the Meta and Google reporting APIs (mock until live), manual entry.
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { action, ActionError } from '@/lib/action';
import { formatINR } from '@/lib/format';
import { SPEND_PLATFORMS } from '@/modules/attribution/models';
import { parseSpendCsv } from './csv';
import { mockDailySpend, spendApiLive } from './mock-api';

interface Upsert {
  platform: string;
  campaignId: string | null;
  external: string;
  date: string;
  spendPaise: number;
  impressions: number | null;
  clicks: number | null;
  leads: number | null;
  source: 'manual' | 'import' | 'api';
}

async function upsertSpend(tx: Tx, orgId: string, userId: string, r: Upsert): Promise<void> {
  await tx.execute(sql`
    insert into ad_spend (organisation_id, platform, campaign_id, external_campaign_id, date, spend_paise, impressions, clicks, platform_leads, source, created_by, updated_by)
    values (${orgId}, ${r.platform}, ${r.campaignId}, ${r.external}, ${r.date}::date, ${r.spendPaise}, ${r.impressions}, ${r.clicks}, ${r.leads}, ${r.source}, ${userId}, ${userId})
    on conflict (organisation_id, platform, external_campaign_id, date) do update set
      spend_paise = excluded.spend_paise, impressions = excluded.impressions, clicks = excluded.clicks, platform_leads = excluded.platform_leads,
      campaign_id = coalesce(excluded.campaign_id, ad_spend.campaign_id), source = excluded.source, deleted_at = null, updated_by = excluded.updated_by, updated_at = now()`);
}

async function campaignIndex(tx: Tx): Promise<Map<string, { id: string; code: string }>> {
  const list = (await tx.execute(sql`select id, code, name from campaigns where deleted_at is null`)) as unknown as { id: string; code: string; name: string }[];
  const m = new Map<string, { id: string; code: string }>();
  for (const c of list) {
    m.set(c.code.toLowerCase(), c);
    m.set(c.name.toLowerCase(), c);
  }
  return m;
}

export const importSpendCsv = action(
  { module: 'ads', perm: 'import', input: z.object({ csv: z.string().min(10).max(2_000_000) }), audit: { action: 'import', entityType: 'ad_spend' }, tags: ['ad-spend'] },
  async ({ tx, session, input, setAudit }) => {
    const parsed = parseSpendCsv(input.csv);
    if (!parsed.rows.length) throw new ActionError(parsed.errors[0]?.message ?? 'No spend rows found in the file');
    const camps = await campaignIndex(tx);
    let unmatched = 0;
    let total = 0;
    for (const r of parsed.rows) {
      const c = r.campaign ? camps.get(r.campaign.toLowerCase()) : undefined;
      if (!c) unmatched++;
      total += r.spendPaise;
      await upsertSpend(tx, session.orgId, session.userId, { platform: r.platform, campaignId: c?.id ?? null, external: c?.code ?? (r.campaign || 'unassigned'), date: r.date, spendPaise: r.spendPaise, impressions: r.impressions, clicks: r.clicks, leads: r.leads, source: 'import' });
    }
    setAudit({ summary: `${parsed.rows.length} spend rows, ${formatINR(total)}` });
    return { imported: parsed.rows.length, totalPaise: total, unmatchedCampaigns: unmatched, errors: parsed.errors.slice(0, 20) };
  },
);

export const pullSpendFromPlatforms = action(
  {
    module: 'ads', perm: 'import', input: z.object({ platform: z.enum(['meta', 'google']), days: z.number().int().min(1).max(90).default(30), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    audit: { action: 'import', entityType: 'ad_spend' }, tags: ['ad-spend'],
  },
  async ({ tx, session, input, setAudit }) => {
    if (spendApiLive(input.platform)) throw new ActionError('Live spend pulls are switched on in Settings, Integrations once the ad account is connected');
    // Campaigns whose channels or name point at this platform.
    const re = input.platform === 'meta' ? '(meta|facebook|instagram|ig)' : '(google|youtube)';
    const camps = (await tx.execute(sql`
      select c.id, c.code from campaigns c where c.deleted_at is null and c.status in ('active', 'paused', 'ended')
        and (c.name ~* ${re} or exists (select 1 from campaign_channels ch join lead_sources s on s.id = ch.source_id where ch.campaign_id = c.id and ch.deleted_at is null and s.name ~* ${re}))`)) as unknown as { id: string; code: string }[];
    const end = new Date(`${input.today}T00:00:00Z`);
    const dates = Array.from({ length: input.days }, (_, i) => new Date(end.getTime() - (i + 1) * 86_400_000).toISOString().slice(0, 10));
    let rowsN = 0;
    let total = 0;
    for (const c of camps) {
      for (const d of mockDailySpend(input.platform, c.code, dates)) {
        await upsertSpend(tx, session.orgId, session.userId, { platform: input.platform, campaignId: c.id, external: c.code, date: d.date, spendPaise: d.spendPaise, impressions: d.impressions, clicks: d.clicks, leads: d.leads, source: 'api' });
        rowsN++;
        total += d.spendPaise;
      }
    }
    setAudit({ summary: `${input.platform} spend pull (mock): ${camps.length} campaigns, ${input.days} days` });
    return { campaigns: camps.length, rows: rowsN, totalPaise: total, mode: 'mock' as const };
  },
);

export const addSpend = action(
  {
    module: 'ads', perm: 'create',
    input: z.object({ platform: z.enum(SPEND_PLATFORMS), campaignId: z.uuid().nullable().default(null), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), spendPaise: z.number().int().min(100).max(10_000_000_000) }),
    audit: { action: 'create', entityType: 'ad_spend' }, tags: ['ad-spend'],
  },
  async ({ tx, session, input, setAudit }) => {
    let code = 'unassigned';
    if (input.campaignId) {
      const [c] = (await tx.execute(sql`select code from campaigns where id = ${input.campaignId} and deleted_at is null`)) as unknown as { code: string }[];
      if (!c) throw new ActionError('Campaign not found');
      code = c.code;
    }
    await upsertSpend(tx, session.orgId, session.userId, { platform: input.platform, campaignId: input.campaignId, external: code, date: input.date, spendPaise: input.spendPaise, impressions: null, clicks: null, leads: null, source: 'manual' });
    setAudit({ summary: `${formatINR(input.spendPaise)} on ${input.platform}, ${input.date}` });
    return { ok: true };
  },
);
