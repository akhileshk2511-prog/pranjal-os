// Partner, reviews and insights queries against the seeded database as app_user (RLS on). Read only.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/types';

vi.mock('@/lib/auth', () => ({ requireSession: async () => { throw new Error('not used'); }, getSession: async () => null }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('staff partner, reviews and insights screens', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let director: Session;

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    const [d] = await owner`select id from users where organisation_id = ${org.id} and email = 'meghna@example.com'`;
    const { sessionForUserId } = await import('@/modules/mcp/principal');
    director = (await sessionForUserId(d!.id as string, org.id as string, 'test'))!;
  });
  afterAll(async () => {
    await owner.end();
  });

  it('lists channel partners with registrations and opens one', async () => {
    const { partnerList, partnerDetail } = await import('@/modules/partners-admin/queries');
    const { rows, summary } = await partnerList(director, 'channel_partner');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.kind === 'channel_partner')).toBe(true);
    expect(summary.partners).toBe(rows.length);
    expect(summary.registrations).toBeGreaterThan(0);
    const d = await partnerDetail(director, rows[0]!.id, 'channel_partner');
    expect(d).not.toBeNull();
    expect(d!.registrations.length).toBe(rows[0]!.registrations);
    // A channel partner id does not open as a co-broker.
    expect(await partnerDetail(director, rows[0]!.id, 'co_broker')).toBeNull();
  });

  it('lists co-brokers separately', async () => {
    const { partnerList } = await import('@/modules/partners-admin/queries');
    const { rows } = await partnerList(director, 'co_broker');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.kind === 'co_broker')).toBe(true);
  });

  it('summarises NPS, visit feedback and promoters', async () => {
    const { reviewsOverview } = await import('@/modules/reviews/queries');
    const r = await reviewsOverview(director);
    expect(r.trend.length).toBeGreaterThan(0);
    expect(r.trend.reduce((n, t) => n + t.responses, 0)).toBeGreaterThan(0);
    expect(r.promotersToAsk.every((p) => p.score >= 9)).toBe(true);
    expect(r.comments.length).toBeGreaterThan(0);
  });

  it('builds per-market medians from our own listings', async () => {
    const { marketInsights } = await import('@/modules/insights/queries');
    const all = await marketInsights(director, null);
    expect(all.markets.length).toBeGreaterThan(0);
    expect(all.totals.liveSale + all.totals.liveRent).toBeGreaterThan(0);
    expect(all.totals.medianSalePerSqftPaise).toBeGreaterThan(0);
    const m = all.markets[0]!;
    const one = await marketInsights(director, m.id);
    expect(one.marketId).toBe(m.id);
    const allNew = all.trend.reduce((n, t) => n + t.newSale + t.newRent, 0);
    const oneNew = one.trend.reduce((n, t) => n + t.newSale + t.newRent, 0);
    expect(oneNew).toBeLessThanOrEqual(allNew);
  });
});
