// M11 lane B against the seeded database as app_user (RLS on): offline conversions with consent and dedupe,
// audience hashing, budget approvals, NPS send and answer, spend import and the ROI report.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoleKey, Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.11', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => {}) }));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: {} }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('marketing in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  const users: Record<string, string> = {};
  const cleanup = { conversions: [] as string[], budgets: [] as string[], feedback: [] as string[], campaignBudget: null as { id: string; budget: number | null } | null, messagesFor: [] as string[], spend: false };
  let granted = { leadId: '', contactId: '' };
  let withdrawn = { leadId: '', contactId: '' };

  const as = (key: string, role: RoleKey) => {
    current.session = {
      sessionId: 'test', userId: users[key]!, orgId, orgName: 'Pranjal Properties', roleKey: role, roleName: role, fullName: `Test ${key}`, email: `${key}@example.com`,
      avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS[role],
    } as Session;
  };
  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    for (const k of ['meghna', 'manager', 'asha']) {
      const [u] = await owner`select id from users where organisation_id = ${orgId} and email = ${`${k}@example.com`}`;
      users[k] = u!.id as string;
    }
    const pickLead = async (status: 'granted' | 'withdrawn') => {
      const [l] = await owner`
        select l.id, l.contact_id from leads l join contacts c on c.id = l.contact_id
        where l.organisation_id = ${orgId} and l.deleted_at is null and not c.do_not_contact and c.primary_phone is not null and c.primary_email is not null
          and (select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'ads_matching' order by cc.captured_at desc limit 1) = ${status}
          and coalesce((select cc.status::text from contact_consents cc where cc.contact_id = c.id and cc.purpose = 'marketing' order by cc.captured_at desc limit 1), '') <> 'withdrawn'
          and not exists (select 1 from suppression_list s where s.deleted_at is null and s.value in (c.primary_phone, c.primary_email, c.whatsapp_phone))
          and not exists (select 1 from feedback_responses f where f.contact_id = c.id and f.created_at > now() - interval '30 days')
        order by l.code limit 1`;
      return { leadId: l!.id as string, contactId: l!.contact_id as string };
    };
    granted = await pickLead('granted');
    withdrawn = await pickLead('withdrawn');
  });

  afterAll(async () => {
    if (cleanup.conversions.length) await owner`delete from conversion_events where id = any(${cleanup.conversions}::uuid[])`;
    if (cleanup.budgets.length) {
      await owner`delete from budget_requests where id = any(${cleanup.budgets}::uuid[])`;
      await owner`delete from approval_requests where entity_id = any(${cleanup.budgets}::uuid[])`;
    }
    if (cleanup.campaignBudget) await owner`update campaigns set budget_paise = ${cleanup.campaignBudget.budget} where id = ${cleanup.campaignBudget.id}`;
    if (cleanup.feedback.length) await owner`delete from feedback_responses where id = any(${cleanup.feedback}::uuid[])`;
    if (cleanup.spend) await owner`delete from ad_spend where external_campaign_id = 'vitest-spend'`;
    await owner`delete from audit_logs where user_agent = 'vitest' and entity_type in ('budget_requests', 'feedback_responses', 'ad_spend', 'conversion_events')`.catch(() => {});
    await owner.end();
  });

  it('records a conversion once per platform with hashes only, then delivers it through the mock', async () => {
    const { withOrg } = await import('@/db/client');
    const { recordConversions, deliverConversion } = await import('@/modules/conversions/service');
    const ref = `vitest.${Date.now()}`;
    const r = await withOrg({ orgId }, (tx) => recordConversions(tx, orgId, { event: 'visit_done', leadId: granted.leadId, refId: ref, platforms: ['meta', 'google'] }));
    expect(r.pending).toHaveLength(2);
    cleanup.conversions.push(...r.pending);
    const again = await withOrg({ orgId }, (tx) => recordConversions(tx, orgId, { event: 'visit_done', leadId: granted.leadId, refId: ref, platforms: ['meta', 'google'] }));
    expect(again).toMatchObject({ pending: [], duplicates: 2 });
    const [c] = await owner`select primary_phone, primary_email from contacts where id = ${granted.contactId}`;
    const rows = await owner`select payload::text as p, external_event_id from conversion_events where id = any(${r.pending}::uuid[])`;
    for (const row of rows) {
      expect(row.p).not.toContain((c!.primary_phone as string).slice(-10));
      expect(row.p).not.toContain(c!.primary_email as string);
      expect(row.external_event_id).toBe(`visit_done.${ref}`);
    }
    for (const id of r.pending) expect(await withOrg({ orgId }, (tx) => deliverConversion(tx, id))).toBe('sent');
    expect(await withOrg({ orgId }, (tx) => deliverConversion(tx, r.pending[0]!))).toBe('noop');
    const sent = await owner`select status, sent_at, payload #>> '{_delivery,mode}' as mode from conversion_events where id = any(${r.pending}::uuid[])`;
    expect(sent.every((s) => s.status === 'sent' && s.sent_at && s.mode === 'mock')).toBe(true);
  });

  it('holds back conversions for people who withdrew ads consent', async () => {
    const { withOrg } = await import('@/db/client');
    const { recordConversions } = await import('@/modules/conversions/service');
    const r = await withOrg({ orgId }, (tx) => recordConversions(tx, orgId, { event: 'booking_confirmed', leadId: withdrawn.leadId, refId: `vitest.${Date.now()}`, platforms: ['meta'], valuePaise: 1_00_000_00 }));
    expect(r).toMatchObject({ pending: [], skipped: 1 });
    const [row] = await owner`select id, status, payload::text as p from conversion_events where lead_id = ${withdrawn.leadId} and external_event_id like 'booking_confirmed.vitest.%' order by created_at desc limit 1`;
    cleanup.conversions.push(row!.id as string);
    expect(row!.status).toBe('skipped_no_consent');
    expect(row!.p).toBe('{}');
  });

  it('audience build uploads only consented people, hashed', async () => {
    const { withOrg } = await import('@/db/client');
    const { buildAudience } = await import('@/modules/audiences/service');
    const [seg] = await owner`select id from segments where organisation_id = ${orgId} and name = 'Active buyers for ads (demo)'`;
    const b = await withOrg({ orgId }, (tx) => buildAudience(tx, seg!.id as string));
    expect(b.total).toBeGreaterThan(0);
    expect(b.skippedNoConsent).toBeGreaterThan(0);
    expect(b.eligible + b.skippedNoConsent + b.skippedNoIdentifier).toBe(b.total);
    expect(b.meta.every((m) => (!m.ph || /^[0-9a-f]{64}$/.test(m.ph)) && (!m.em || /^[0-9a-f]{64}$/.test(m.em)))).toBe(true);
    // A Google Customer Match sync through the mock records uploaded and matched counts.
    const { runAudienceSync } = await import('@/modules/audiences/service');
    const [sync] = await owner`insert into audience_syncs (organisation_id, segment_id, platform) values (${orgId}, ${seg!.id}, 'google')
      on conflict (segment_id, platform) do update set status = 'pending' returning id`;
    try {
      const r = await withOrg({ orgId }, (tx) => runAudienceSync(tx, sync!.id as string));
      expect(r).toMatchObject({ status: 'succeeded', uploaded: b.eligible });
      const [row] = await owner`select status, uploaded_count, matched_count, external_audience_id, last_synced_at from audience_syncs where id = ${sync!.id}`;
      expect(row!.status).toBe('succeeded');
      expect(row!.matched_count).toBeLessThanOrEqual(row!.uploaded_count as number);
      expect(String(row!.external_audience_id)).toMatch(/^mock_google_list_/);
    } finally {
      await owner`delete from audience_syncs where id = ${sync!.id}`;
    }
  });

  it('budgets: a manager cannot approve their own or a large one; a director can', async () => {
    const B = await import('@/modules/budgets/actions');
    const [camp] = await owner`select id, budget_paise from campaigns where organisation_id = ${orgId} and code = 'lokhandwala-rentals-meta'`;
    cleanup.campaignBudget = { id: camp!.id as string, budget: camp!.budget_paise == null ? null : Number(camp!.budget_paise) };
    as('manager', 'sales_manager');
    const big = ok(await B.requestBudget({ campaignId: camp!.id as string, amountPaise: 2_50_000_00, periodStart: '2026-12-15', periodEnd: '2027-01-14', justification: 'vitest launch push' }));
    cleanup.budgets.push(big.id);
    expect(big.approver).toBe('director');
    const own = await B.decideBudget({ id: big.id, decision: 'approved' });
    expect(own.ok).toBe(false);
    as('meghna', 'director');
    const small = ok(await B.requestBudget({ campaignId: null, amountPaise: 40_000_00, periodStart: '2026-12-15', periodEnd: '2026-12-31', justification: 'vitest small one' }));
    cleanup.budgets.push(small.id);
    as('manager', 'sales_manager');
    expect(ok(await B.decideBudget({ id: small.id, decision: 'approved' })).status).toBe('approved');
    as('asha', 'agent');
    expect((await B.decideBudget({ id: big.id, decision: 'approved' })).ok).toBe(false);
    as('meghna', 'director');
    ok(await B.decideBudget({ id: big.id, decision: 'approved', note: 'go' }));
    const [after] = await owner`select budget_paise from campaigns where id = ${camp!.id}`;
    expect(Number(after!.budget_paise)).toBe((cleanup.campaignBudget.budget ?? 0) + 2_50_000_00);
    const [appr] = await owner`select status, approver_id from approval_requests where entity_id = ${big.id}`;
    expect(appr).toMatchObject({ status: 'approved', approver_id: users.meghna });
  });

  it('NPS: survey goes out as a service message and the public answer is saved once', async () => {
    const { withOrg } = await import('@/db/client');
    const { sendSurvey } = await import('@/modules/nps/service');
    const { submitNps } = await import('@/modules/nps/public-actions');
    const r = await withOrg({ orgId }, (tx) => sendSurvey(tx, orgId, users.meghna!, { contactId: granted.contactId, leadId: granted.leadId }));
    if (!r.ok) throw new Error(r.reason);
    cleanup.feedback.push(r.id);
    const [msg] = await owner`select body from messages where contact_id = ${granted.contactId} and body like ${`%/nps/${r.token}%`}`;
    expect(msg).toBeTruthy();
    const twice = await withOrg({ orgId }, (tx) => sendSurvey(tx, orgId, users.meghna!, { contactId: granted.contactId }));
    expect(twice.ok).toBe(false);
    expect(await submitNps({ token: r.token, score: 11 })).toMatchObject({ ok: false });
    expect(await submitNps({ token: r.token, score: 9, comment: 'vitest' })).toEqual({ ok: true });
    expect(await submitNps({ token: r.token, score: 2 })).toMatchObject({ ok: false });
    const [f] = await owner`select score, comment, submitted_at from feedback_responses where id = ${r.id}`;
    expect(f).toMatchObject({ score: 9, comment: 'vitest' });
    await owner`delete from messages where contact_id = ${granted.contactId} and body like ${`%/nps/${r.token}%`}`;
  });

  it('spend CSV import and the ROI report', async () => {
    const S = await import('@/modules/ad-spend/actions');
    const { roiReport } = await import('@/modules/attribution/service');
    as('meghna', 'director');
    cleanup.spend = true;
    const res = ok(await S.importSpendCsv({ csv: 'date,platform,campaign,spend\n2026-12-01,Facebook,vitest-spend,"1,000"\n2026-12-02,meta,vitest-spend,500\nbad,meta,x,1\n' }));
    expect(res).toMatchObject({ imported: 2, totalPaise: 1_500_00, unmatchedCampaigns: 2 });
    expect(res.errors).toHaveLength(1);
    const r = await roiReport(current.session!, 'position_based', '2026-09-01', '2026-12-31');
    expect(r.totals.leads).toBeGreaterThan(100);
    expect(r.totals.spendPaise).toBeGreaterThan(0);
    const meta = r.channels.find((c) => c.key === 'meta');
    expect(meta?.spendPaise).toBeGreaterThan(0);
    expect(meta?.costPerLeadPaise).toBeGreaterThan(0);
    const credited = r.channels.reduce((a, c) => a + c.leads, 0);
    expect(credited).toBeCloseTo(r.totals.leads, 0);
  });
});
