// Pipelines: pure move rules (checkMove, statusForStage, missingFields), seed shape, and changeStage's core
// (moveLeadToStage) against Postgres as app_user with RLS on: required fields, lost reason, history, idempotency.
// The DB part creates one website lead with a fake +91 90000 7XXXX number and soft-deletes it afterwards.
import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/realtime/server', () => ({
  publish: vi.fn(async () => {}),
  toastUser: vi.fn(async () => {}),
  topics: { org: (id: string) => `org:${id}`, orgLeads: (id: string) => `org:${id}:leads`, lead: (id: string) => `lead:${id}`, user: (id: string) => `user:${id}`, board: (o: string, p: string) => `org:${o}:board:${p}` },
}));
vi.mock('@/modules/matching/jobs', () => ({ enqueueMatchRecompute: vi.fn(async () => {}) }));

import { DEFAULT_LOST_REASONS, DEFAULT_PIPELINES } from '@/db/seed/pipelines';
import { missingFields } from '@/modules/pipelines/fields';
import { checkMove, leadValuePaise, stageColor, statusForStage, type StageLite } from '@/modules/pipelines/service';
import { calendarItems } from '@/modules/pipelines/queries';
import { rangeFor } from '@/modules/pipelines/calendar-range';

const stage = (p: Partial<StageLite> = {}): StageLite => ({
  id: 's2', key: 'qualified', name: 'Qualified', pipelineId: 'p1', category: 'open', position: 2,
  requiredFields: ['budget', 'localities', 'bhk'], isActive: true, ...p,
});

describe('checkMove', () => {
  const lead = { intent: 'rent' };
  it('lists the required fields a lead is missing', () => {
    const r = checkMove({ fromStageId: 's1', to: stage(), leadPipelineId: 'p1', lead });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe('needs_fields');
      expect(r.missing?.map((m) => m.key)).toEqual(['budget', 'localities', 'bhk']);
    }
  });
  it('passes once the fields are set (rent counts as budget for rentals)', () => {
    const r = checkMove({ fromStageId: 's1', to: stage(), leadPipelineId: 'p1', lead: { intent: 'rent', rentMaxPaise: 80_000_00, microMarketIds: ['m1'], bhkMax: 2 } });
    expect(r).toEqual({ ok: true, noop: false });
  });
  it('needs a reason for Lost', () => {
    const lost = stage({ id: 'sl', key: 'lost', category: 'lost', requiredFields: [] });
    const r = checkMove({ fromStageId: 's1', to: lost, leadPipelineId: 'p1', lead });
    expect(r.ok === false && r.code).toBe('needs_lost_reason');
    expect(checkMove({ fromStageId: 's1', to: lost, leadPipelineId: 'p1', lead, lostReasonId: 'r1' }).ok).toBe(true);
  });
  it('rejects other pipelines and switched-off stages, and flags a same-stage move as a no-op', () => {
    expect(checkMove({ fromStageId: 's1', to: stage({ pipelineId: 'p2' }), leadPipelineId: 'p1', lead }).ok).toBe(false);
    const off = checkMove({ fromStageId: 's1', to: stage({ isActive: false, requiredFields: [] }), leadPipelineId: 'p1', lead });
    expect(off.ok === false && off.code).toBe('inactive_stage');
    expect(checkMove({ fromStageId: 's2', to: stage({ requiredFields: [] }), leadPipelineId: 'p1', lead })).toEqual({ ok: true, noop: true });
  });
});

describe('pipeline helpers', () => {
  it('maps stage category to lead status', () => {
    expect(statusForStage({ category: 'won', key: 'won' }, 'open')).toBe('won');
    expect(statusForStage({ category: 'lost', key: 'lost' }, 'open')).toBe('lost');
    expect(statusForStage({ category: 'open', key: 'new' }, 'lost')).toBe('new');
    expect(statusForStage({ category: 'open', key: 'contacted' }, 'new')).toBe('open');
  });
  it('values a lead by deal value, then budget, then rent', () => {
    expect(leadValuePaise({ budgetMaxPaise: 5, rentMaxPaise: 3, customFields: { dealValuePaise: 9 } })).toBe(9);
    expect(leadValuePaise({ budgetMaxPaise: 5, rentMaxPaise: 3 })).toBe(5);
    expect(leadValuePaise({ rentMaxPaise: 3 })).toBe(3);
  });
  it('reports missing token and deal value from custom fields', () => {
    expect(missingFields(['token_amount', 'deal_value'], { intent: 'buy', customFields: { tokenAmountPaise: 100 } }).map((m) => m.key)).toEqual(['deal_value']);
  });
  it('resolves stage colour tokens to hex', () => {
    expect(stageColor('green')).toBe('#16a34a');
    expect(stageColor('#123456')).toBe('#123456');
    expect(stageColor(null)).toMatch(/^#/);
  });
  it('builds a six-week month range starting Monday', () => {
    const r = rangeFor('month', new Date(2026, 11, 11));
    expect(r.from.getDay()).toBe(1);
    expect((+r.to - +r.from) / 864e5).toBeGreaterThanOrEqual(35);
    expect((+r.to - +r.from) / 864e5 % 7).toBe(0);
  });
});

describe('default pipelines seed', () => {
  it('has Rental, Resale, New project and Commercial lease, each with one won and one lost stage', () => {
    expect(DEFAULT_PIPELINES.map((p) => p.name)).toEqual(['Rental', 'Resale', 'New project', 'Commercial lease']);
    for (const p of DEFAULT_PIPELINES) {
      expect(p.stages.filter((s) => s.category === 'won')).toHaveLength(1);
      expect(p.stages.filter((s) => s.category === 'lost')).toHaveLength(1);
      const open = p.stages.filter((s) => !s.category || s.category === 'open').map((s) => s.probability);
      expect([...open].sort((a, b) => a - b)).toEqual(open);
      expect(new Set(p.stages.map((s) => s.key)).size).toBe(p.stages.length);
    }
    expect(DEFAULT_LOST_REASONS.length).toBeGreaterThanOrEqual(8);
  });
});

const run = process.env.DATABASE_URL && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('moveLeadToStage in the database', () => {
  let orgId = '';
  let leadId = '';
  let contactId = '';
  let st: Record<string, string> = {};
  let reasonId = '';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- loaded lazily so the pure tests run without a DB
  let mod: any;
  let session: import('@/lib/auth/types').Session;

  beforeAll(async () => {
    const { ownerDb, withOrg } = await import('@/db/client');
    const s = await import('@/db/schema');
    const { captureLead } = await import('@/modules/leads/capture');
    const { moveLeadToStage } = await import('@/modules/pipelines/move');
    mod = { ownerDb, withOrg, s, moveLeadToStage };
    const db = ownerDb();
    const [org] = await db.select({ id: s.organisations.id }).from(s.organisations).where(eq(s.organisations.slug, 'pranjal-properties'));
    orgId = org!.id;
    const [director] = await db.select({ id: s.users.id, name: s.users.fullName }).from(s.users).where(and(eq(s.users.organisationId, orgId), eq(s.users.email, 'meghna@example.com')));
    session = {
      sessionId: 'test', userId: director!.id, orgId, orgName: 'Test', roleKey: 'director', roleName: 'Director', fullName: director!.name,
      email: 'meghna@example.com', avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en',
      permissions: { leads: { view: 'all', edit: 'all' } },
    };
    const r = await captureLead({
      orgId, source: 'website', kind: 'enquiry', intent: 'rent', name: 'Pipeline Testlead',
      phone: `+91 90000 7${String(Date.now()).slice(-4)}`, consent: { purposes: ['data_processing'] },
    });
    leadId = r.leadId;
    contactId = r.contactId;
    const [lead] = await db.select({ pipelineId: s.leads.pipelineId }).from(s.leads).where(eq(s.leads.id, leadId));
    const rows = await db.select({ id: s.stages.id, key: s.stages.key }).from(s.stages).where(eq(s.stages.pipelineId, lead!.pipelineId)).orderBy(asc(s.stages.position));
    st = Object.fromEntries(rows.map((x) => [x.key, x.id]));
    const [reason] = await db.select({ id: s.lostReasons.id }).from(s.lostReasons).where(eq(s.lostReasons.organisationId, orgId)).limit(1);
    reasonId = reason!.id;
  });

  afterAll(async () => {
    if (!mod || !leadId) return;
    const db = mod.ownerDb();
    await db.execute(sql`update leads set deleted_at = now() where id = ${leadId}`);
    await db.execute(sql`update contacts set deleted_at = now(), primary_email = null where id = ${contactId}`);
  });

  const move = (input: Record<string, unknown>) =>
    mod.withOrg({ orgId, userId: session.userId }, (tx: unknown) => mod.moveLeadToStage(tx, session, { leadId, ...input }));
  const history = async () => {
    const db = mod.ownerDb();
    const r = await db.execute(sql`select count(*)::int as c from stage_history where lead_id = ${leadId}`);
    return (r as unknown as { c: number }[])[0]!.c;
  };

  it('refuses Qualified without budget, localities and BHK, naming the missing keys', async () => {
    await expect(move({ toStageId: st.qualified })).rejects.toMatchObject({ name: 'ActionError', fieldErrors: { missing: expect.arrayContaining(['localities', 'bhk']) } });
  });

  it('moves with the fields filled in, bumps the version and writes history and an activity', async () => {
    const before = await history();
    const db = mod.ownerDb();
    const [mm] = await db.select({ id: mod.s.microMarkets.id }).from(mod.s.microMarkets).where(eq(mod.s.microMarkets.organisationId, orgId)).limit(1);
    const r = await move({ toStageId: st.qualified, fields: { rentMaxPaise: 85_000_00, microMarketIds: [mm.id], bhkMin: 2, bhkMax: 2 } });
    expect(r.changed).toBe(true);
    expect(r.toStageName).toBe('Qualified');
    expect(await history()).toBe(before + 1);
    const [l] = await db.select().from(mod.s.leads).where(eq(mod.s.leads.id, leadId));
    expect(l.stageId).toBe(st.qualified);
    expect(l.status).toBe('open');
    expect(l.version).toBe(r.version);
    const acts = await db.execute(sql`select count(*)::int as c from activities where lead_id = ${leadId} and type = 'stage_change'`);
    expect((acts as unknown as { c: number }[])[0]!.c).toBeGreaterThanOrEqual(1);
  });

  it('is idempotent: the same move again changes nothing', async () => {
    const before = await history();
    const r = await move({ toStageId: st.qualified });
    expect(r.changed).toBe(false);
    expect(await history()).toBe(before);
  });

  it('needs a lost reason, then records it', async () => {
    await expect(move({ toStageId: st.lost })).rejects.toMatchObject({ fieldErrors: { lostReasonId: expect.any(Array) } });
    const r = await move({ toStageId: st.lost, lostReasonId: reasonId, note: 'Went with another broker' });
    expect(r.changed).toBe(true);
    const [l] = await mod.ownerDb().select().from(mod.s.leads).where(eq(mod.s.leads.id, leadId));
    expect(l.status).toBe('lost');
    expect(l.lostReasonId).toBe(reasonId);
    expect(l.lostAt).toBeTruthy();
  });

  it('undo moves back without asking for required fields again', async () => {
    const r = await move({ toStageId: st.token, undo: true });
    expect(r.changed).toBe(true);
    const [l] = await mod.ownerDb().select().from(mod.s.leads).where(eq(mod.s.leads.id, leadId));
    expect(l.status).toBe('open');
    expect(l.lostReasonId).toBeNull();
  });

  it('lists calendar items for the org within a window', async () => {
    const now = new Date();
    const items = await mod.withOrg({ orgId, userId: session.userId }, (tx: never) =>
      calendarItems(tx, session, new Date(+now - 30 * 864e5).toISOString(), new Date(+now + 30 * 864e5).toISOString(), false),
    );
    expect(Array.isArray(items)).toBe(true);
  });
});
