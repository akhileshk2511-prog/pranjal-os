// M15 lane A against the seeded database as app_user (RLS on), offline AI only. Every case runs inside a
// transaction that is rolled back, so nothing is left behind: lead summary draft, reply draft, call transcript
// pipeline (transcript row, AI QA score, call summary, requirement suggestion, timeline line), listing copy in
// three languages, and the hourly AI quota.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: () => {} }));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: { lead: (id: string) => `lead:${id}` } }));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

class Rollback extends Error {}

run('AI layer in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  let userId = '';
  let leadId = '';
  let conversationId = '';
  let callId = '';
  let listingId = '';

  /** Runs fn under RLS for the org and always rolls back. */
  async function inTx<T>(fn: (tx: import('@/db/client').Tx) => Promise<T>): Promise<T> {
    const { withOrg } = await import('@/db/client');
    let out: T | undefined;
    await withOrg({ orgId, userId }, async (tx) => {
      out = await fn(tx);
      throw new Rollback();
    }).catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
    return out as T;
  }

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null limit 1`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const [u] = await owner`select id from users where organisation_id = ${orgId} and email = 'meghna@example.com'`;
    userId = u!.id as string;
    const [l] = await owner`select id from leads where organisation_id = ${orgId} and deleted_at is null order by code limit 1`;
    leadId = l!.id as string;
    const [c] = await owner`select c.id from conversations c where c.organisation_id = ${orgId} and exists (select 1 from messages m where m.conversation_id = c.id and m.direction = 'inbound') limit 1`;
    conversationId = c!.id as string;
    const [k] = await owner`select id from calls where organisation_id = ${orgId} and lead_id is not null and talk_seconds > 0 order by started_at desc nulls last limit 1`;
    callId = k!.id as string;
    const [li] = await owner`select id from listings where organisation_id = ${orgId} and deleted_at is null and listing_type = 'rent' limit 1`;
    listingId = li!.id as string;
  });

  afterAll(async () => {
    await owner.end();
  });

  it('lead summary: a schema-valid draft with the prompt version and token counts', async () => {
    const { generateLeadSummary, latestLeadSummary } = await import('@/modules/ai/summary/service');
    const r = await inTx(async (tx) => {
      const d = await generateLeadSummary(tx, { orgId, userId, leadId });
      const latest = await latestLeadSummary(tx, leadId);
      const { aiOutputs } = await import('@/db/schema');
      const { eq } = await import('drizzle-orm');
      const [row] = await tx.select().from(aiOutputs).where(eq(aiOutputs.id, d.id));
      return { d, latest, row };
    });
    expect(r.d.status).toBe('draft');
    expect(r.d.provider).toBe('mock');
    expect(r.latest?.id).toBe(r.d.id);
    expect(r.row!.tokensIn).toBeGreaterThan(0);
    expect((r.row!.output as { _meta: { promptVersion: string } })._meta.promptVersion).toBe('lead-summary.v1');
  });

  it('reply draft for an inbox conversation', async () => {
    const { generateReplyDraft } = await import('@/modules/ai/replies/service');
    const r = await inTx((tx) => generateReplyDraft(tx, { orgId, userId, conversationId, contactFirstName: 'Riya', agentFirstName: 'Meghna' }));
    expect(r.draft.text).toMatch(/^Hi Riya, /);
    expect(r.draft.text.endsWith('Meghna')).toBe(true);
  });

  it('call pipeline: transcript, AI QA score, summary, suggestion and timeline line; human QA untouched', async () => {
    const { processCallTranscript, callInsight } = await import('@/modules/ai/transcripts/service');
    const r = await inTx(async (tx) => {
      const first = await processCallTranscript(tx, { orgId, callId, userId, force: true });
      const again = await processCallTranscript(tx, { orgId, callId, userId });
      const insight = await callInsight(tx, callId);
      const { qaScorecards } = await import('@/db/schema');
      const { and, eq, isNull } = await import('drizzle-orm');
      const aiCards = await tx.select().from(qaScorecards).where(and(eq(qaScorecards.callId, callId), isNull(qaScorecards.reviewerId)));
      return { first, again, insight, aiCards };
    });
    expect(r.first?.insight.summary.length).toBeGreaterThan(10);
    expect(r.first?.activity?.title).toMatch(/^Call summary/);
    expect(r.again?.activity).toBeNull(); // second run without force reuses the transcript
    expect(r.insight?.qaTotal).toBeGreaterThan(0);
    expect(['positive', 'neutral', 'mixed', 'negative']).toContain(r.insight?.sentiment);
    expect(r.aiCards).toHaveLength(0);
  });

  it('listing copy in en, hi and mr passes fair-housing', async () => {
    const { generateListingCopy } = await import('@/modules/ai/listing-writer/service');
    const { copyIssues } = await import('@/modules/ai/listing-writer/logic');
    for (const lang of ['en', 'hi', 'mr'] as const) {
      const r = await inTx((tx) => generateListingCopy(tx, { orgId, userId, listingId, lang }));
      expect(r.lang).toBe(lang);
      expect(copyIssues(r.copy)).toEqual([]);
    }
  });

  it('the hourly AI quota stops further answers', async () => {
    vi.stubEnv('AI_HOURLY_LIMIT', '1');
    const { generateLeadSummary } = await import('@/modules/ai/summary/service');
    await expect(
      inTx(async (tx) => {
        await generateLeadSummary(tx, { orgId, userId, leadId });
        await generateLeadSummary(tx, { orgId, userId, leadId });
      }),
    ).rejects.toThrow(/AI answers/);
    vi.unstubAllEnvs();
  });
});
