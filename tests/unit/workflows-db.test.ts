// M11 lane A against the seeded database as app_user (RLS on): build an automation, start it from an event, run the
// condition, the wait (fake clock), the task and the template send; segments count, materialise and test one lead.
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Session } from '@/lib/auth/types';
import { DEFAULT_PERMISSIONS } from '@/lib/rbac';

const current: { session: Session | null } = { session: null };
vi.mock('@/lib/auth', () => ({
  requireSession: async () => {
    if (!current.session) throw new Error('no session');
    return current.session;
  },
  getSession: async () => current.session,
  requestMeta: async () => ({ ip: '127.0.0.9', userAgent: 'vitest' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ updateTag: () => {}, revalidateTag: () => {} }));
vi.mock('next/server', () => ({ after: () => {} }));
vi.mock('@/lib/realtime/server', () => ({ publish: vi.fn(async () => {}), toastUser: vi.fn(async () => {}), topics: { org: (id: string) => `org:${id}`, lead: (id: string) => `lead:${id}`, orgLeads: (id: string) => `org:${id}:leads`, user: (id: string) => `user:${id}` } }));
const enqueued: { name: string; payload: unknown; opts: unknown }[] = [];
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async (name: string, payload: unknown, opts: unknown) => (enqueued.push({ name, payload, opts }), 'job')) }));

const ownerUrl = process.env.DATABASE_URL;
const run = ownerUrl && process.env.DATABASE_URL_APP ? describe : describe.skip;

run('workflows and segments in the database', () => {
  const owner = postgres(ownerUrl!, { max: 1, onnotice: () => {} });
  let orgId = '';
  let director = '';
  let lead = { id: '', code: '', contactId: '', owner: '' as string | null };
  let templateId = '';
  const workflowIds: string[] = [];
  const segmentIds: string[] = [];
  const touched: { id: string; temperature: string; status: string }[] = [];
  let pausedIds: string[] = [];

  const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
    if (!r.ok) throw new Error(r.error);
    return r.data;
  };

  beforeAll(async () => {
    const [org] = await owner`select id from organisations where slug = 'pranjal-properties' and deleted_at is null`;
    if (!org) throw new Error('Run pnpm db:fresh first');
    orgId = org.id as string;
    const [u] = await owner`select id from users where organisation_id = ${orgId} and email = 'meghna@example.com'`;
    director = u!.id as string;
    current.session = {
      sessionId: 't', userId: director, orgId, orgName: 'Pranjal Properties', roleKey: 'director', roleName: 'Director', fullName: 'Test Director',
      email: 'meghna@example.com', avatarUrl: null, branchId: null, teamIds: [], isSuperAdmin: false, locale: 'en', permissions: DEFAULT_PERMISSIONS.director,
    } as Session;
    // A lead with an owner and a WhatsApp number that can receive service messages.
    const [l] = await owner`
      select l.id, l.code, l.contact_id, l.owner_user_id, l.temperature::text as temperature, l.status::text as status from leads l join contacts c on c.id = l.contact_id
      where l.organisation_id = ${orgId} and l.deleted_at is null and l.owner_user_id is not null and l.status = 'new'
        and coalesce(c.whatsapp_phone, c.primary_phone) is not null and not c.do_not_contact and not c.dnd
        and not exists (select 1 from suppression_list s where s.deleted_at is null and s.value in (c.primary_phone, c.whatsapp_phone))
        and not exists (select 1 from workflow_runs r where r.subject_id = l.id)
      order by l.code limit 1`;
    lead = { id: l!.id as string, code: l!.code as string, contactId: l!.contact_id as string, owner: l!.owner_user_id as string };
    touched.push({ id: lead.id, temperature: l!.temperature as string, status: l!.status as string });
    const [t] = await owner`select id from message_templates where organisation_id = ${orgId} and name = 'inbox_follow_up' and approval = 'approved'`;
    templateId = t!.id as string;
    // Other live automations (the seeded ones) would also react to our events; hold them during the test.
    pausedIds = (await owner`update workflows set status = 'paused' where organisation_id = ${orgId} and status = 'active' returning id`).map((r) => r.id as string);
  });

  afterAll(async () => {
    if (workflowIds.length) {
      await owner`delete from activities where ref_table = 'workflow_runs' and ref_id in (select id from workflow_runs where workflow_id = any(${workflowIds}::uuid[]))`;
      await owner`delete from messages where conversation_id in (select id from conversations where contact_id = ${lead.contactId}) and template_id = ${templateId} and created_at > now() - interval '10 minutes'`;
      await owner`delete from tasks where source = 'workflow' and lead_id = ${lead.id}`;
      await owner`delete from workflows where id = any(${workflowIds}::uuid[])`;
    }
    if (pausedIds.length) await owner`update workflows set status = 'active' where id = any(${pausedIds}::uuid[])`;
    if (segmentIds.length) await owner`delete from segments where id = any(${segmentIds}::uuid[])`;
    for (const t of touched) await owner`update leads set temperature = ${t.temperature}::temperature, status = ${t.status}::lead_status where id = ${t.id}`;
    await owner.end();
  });

  it('lead_created runs: condition yes, task for the owner, wait, then a WhatsApp send once auto-send is on', async () => {
    const A = await import('@/modules/workflows/actions');
    const { emitEvent } = await import('@/modules/workflows');
    const { advanceRun } = await import('@/modules/workflows/runner');
    const { withOrg } = await import('@/db/client');

    const { id } = ok(await A.createWorkflow({ name: `Test welcome ${Date.now()}`, trigger: 'lead_created' }));
    workflowIds.push(id);
    const graph = {
      nodes: [
        { id: 'trigger', kind: 'trigger' as const, config: { event: 'lead_created' }, position: { x: 0, y: 0 } },
        { id: 'c1', kind: 'condition' as const, config: { field: 'lead.status', op: 'eq', value: 'new' }, position: { x: 0, y: 100 } },
        { id: 'a1', kind: 'action' as const, config: { type: 'create_task', title: 'Workflow test call', taskType: 'callback', dueInHours: 1, assignTo: 'owner' }, position: { x: 0, y: 200 } },
        { id: 'w1', kind: 'wait' as const, config: { amount: 2, unit: 'hours' }, position: { x: 0, y: 300 } },
        { id: 'a2', kind: 'action' as const, config: { type: 'send_template', channel: 'whatsapp', templateId }, position: { x: 0, y: 400 } },
        { id: 'a3', kind: 'action' as const, config: { type: 'update_field', field: 'temperature', value: 'hot' }, position: { x: 0, y: 500 } },
      ],
      edges: [{ from: 'trigger', to: 'c1' }, { from: 'c1', to: 'a1', label: 'yes' as const }, { from: 'a1', to: 'w1' }, { from: 'w1', to: 'a2' }, { from: 'a2', to: 'a3' }],
    };
    ok(await A.saveWorkflow({ id, name: 'Test welcome', graph, triggerConfig: {}, allowAutoSend: true, perContactPerDay: 1 }));
    // Draft workflows do not listen to events.
    const none = await withOrg({ orgId }, (tx) => emitEvent(tx, orgId, { type: 'lead_created', leadId: lead.id }));
    expect(none).toEqual([]);
    ok(await A.setWorkflowStatus({ id, status: 'active' }));

    const [runId] = await withOrg({ orgId }, (tx) => emitEvent(tx, orgId, { type: 'lead_created', leadId: lead.id, data: { source: 'test' } }));
    expect(runId).toBeTruthy();
    // A second event while the first run is live does not start another.
    expect(await withOrg({ orgId }, (tx) => emitEvent(tx, orgId, { type: 'lead_created', leadId: lead.id }))).toEqual([]);

    const t0 = new Date();
    const first = await advanceRun(orgId, runId!, t0);
    expect(first.status).toBe('waiting');
    expect(first.wakeAt!.getTime() - t0.getTime()).toBe(2 * 3600_000);
    const [task] = await owner`select assignee_id, title from tasks where lead_id = ${lead.id} and source = 'workflow' and title = 'Workflow test call'`;
    expect(task?.assignee_id).toBe(lead.owner);
    expect(enqueued.some((e) => e.name === 'workflow.run' && (e.payload as { workflowRunId: string }).workflowRunId === runId)).toBe(true);

    // Woken too early: nothing happens.
    expect((await advanceRun(orgId, runId!, new Date(t0.getTime() + 60_000))).status).toBe('waiting');
    // After the wait: the template goes out through the WhatsApp mock and the field is set.
    const done = await advanceRun(orgId, runId!, new Date(t0.getTime() + 2 * 3600_000 + 1000));
    expect(done.status).toBe('completed');
    // Two steps can start in the same millisecond, so ties fall back to the expected order.
    const steps = await owner`select node_id, status, output from workflow_run_steps where run_id = ${runId!} order by started_at, array_position(array['c1','a1','w1','a2','a3'], node_id)`;
    expect(steps.map((s) => s.node_id)).toEqual(['c1', 'a1', 'w1', 'a2', 'a3']);
    expect(steps.every((s) => s.status === 'completed')).toBe(true);
    const send = steps.find((s) => s.node_id === 'a2')!.output as { messageId?: string; skipped?: string };
    expect(send.messageId).toBeTruthy();
    const [msg] = await owner`select template_id from messages where id = ${send.messageId!}`;
    expect(msg?.template_id).toBe(templateId);
    const [l] = await owner`select temperature::text as t from leads where id = ${lead.id}`;
    expect(l!.t).toBe('hot');
    const [act] = await owner`select title from activities where ref_table = 'workflow_runs' and ref_id = ${runId!} and title like '%Workflow test call%'`;
    expect(act).toBeTruthy();

    const hist = ok(await A.fetchRuns({ workflowId: id }));
    expect(hist[0]!.status).toBe('completed');
    expect(hist[0]!.steps.map((s) => s.label)).toContain('Wait 2 hours');
  });

  it('with auto-send off, a message becomes a task for the owner; stage filter and manual start work', async () => {
    const A = await import('@/modules/workflows/actions');
    const { emitEvent } = await import('@/modules/workflows');
    const { advanceRun } = await import('@/modules/workflows/runner');
    const { withOrg } = await import('@/db/client');
    const [stage] = await owner`select id from stages where organisation_id = ${orgId} and key = 'qualified' limit 1`;
    const { id } = ok(await A.createWorkflow({ name: `Test stage ${Date.now()}`, trigger: 'stage_changed' }));
    workflowIds.push(id);
    ok(
      await A.saveWorkflow({
        id,
        name: 'Test stage',
        graph: {
          nodes: [
            { id: 'trigger', kind: 'trigger', config: { event: 'stage_changed' }, position: { x: 0, y: 0 } },
            { id: 'a1', kind: 'action', config: { type: 'send_template', channel: 'whatsapp', templateId }, position: { x: 0, y: 100 } },
          ],
          edges: [{ from: 'trigger', to: 'a1' }],
        },
        triggerConfig: { stageId: stage!.id as string },
        allowAutoSend: false,
        perContactPerDay: 3,
      }),
    );
    ok(await A.setWorkflowStatus({ id, status: 'active' }));
    expect(await withOrg({ orgId }, (tx) => emitEvent(tx, orgId, { type: 'stage_changed', leadId: lead.id, data: { stageId: '00000000-0000-7000-8000-000000000000' } }))).toEqual([]);
    const [runId] = await withOrg({ orgId }, (tx) => emitEvent(tx, orgId, { type: 'stage_changed', leadId: lead.id, data: { stageId: stage!.id } }));
    expect((await advanceRun(orgId, runId!)).status).toBe('completed');
    const [s] = await owner`select output from workflow_run_steps where run_id = ${runId!}`;
    expect((s!.output as { held?: boolean }).held).toBe(true);
    const [t] = await owner`select title from tasks where lead_id = ${lead.id} and source = 'workflow' and title like 'Send "inbox_follow_up"%'`;
    expect(t).toBeTruthy();
    // Manual start by lead code.
    const started = ok(await A.startWorkflow({ workflowId: id, leadCode: lead.code }));
    expect(started.started).toBe(1);
    expect((await A.startWorkflow({ workflowId: id, leadCode: 'L-NOPE' })).ok).toBe(false);
    // Archiving stops the live run.
    const arch = ok(await A.setWorkflowStatus({ id, status: 'archived' }));
    expect(arch.cancelled).toBe(1);
  });

  it('switching on refuses a broken graph', async () => {
    const A = await import('@/modules/workflows/actions');
    const { id } = ok(await A.createWorkflow({ name: `Test broken ${Date.now()}`, trigger: 'manual' }));
    workflowIds.push(id);
    const r = await A.setWorkflowStatus({ id, status: 'active' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('Connect the trigger to a first step');
  });

  it('segments: preview count equals materialised members; one-lead test; other modules\' lists are left alone', async () => {
    const S = await import('@/modules/segments/actions');
    const { leadInSegment, recomputeSegment } = await import('@/modules/segments/service');
    const { withOrg } = await import('@/db/client');
    const definition = { match: 'all' as const, rules: [{ field: 'intent' as const, values: ['rent'] }, { field: 'status' as const, values: ['new', 'open'] }] };
    const preview = ok(await S.previewSegment({ definition }));
    const [expected] = await owner`select count(distinct contact_id)::int as n from leads where organisation_id = ${orgId} and deleted_at is null and intent = 'rent' and status in ('new','open')`;
    expect(preview.contacts).toBe(expected!.n);
    expect(preview.sample.length).toBeGreaterThan(0);
    const saved = ok(await S.saveSegment({ name: `Test renters ${Date.now()}`, definition }));
    segmentIds.push(saved.id);
    expect(saved.members).toBe(expected!.n);
    const [m] = await owner`select count(*)::int as n from segment_members where segment_id = ${saved.id}`;
    expect(m!.n).toBe(expected!.n);
    const [renter] = await owner`select id from leads where organisation_id = ${orgId} and intent = 'rent' and status in ('new','open') and deleted_at is null limit 1`;
    const [buyer] = await owner`select id from leads where organisation_id = ${orgId} and intent = 'buy' and deleted_at is null limit 1`;
    expect(await withOrg({ orgId }, (tx) => leadInSegment(tx, saved.id, renter!.id as string))).toBe(true);
    expect(await withOrg({ orgId }, (tx) => leadInSegment(tx, saved.id, buyer!.id as string))).toBe(false);
    // Duplicate names are refused.
    const dupe = await S.saveSegment({ name: (await owner`select name from segments where id = ${saved.id}`)[0]!.name as string, definition });
    expect(dupe.ok).toBe(false);
    // A list written by another module keeps its members.
    const [foreign] = await owner`insert into segments (organisation_id, name, entity, definition, is_dynamic, member_count) values (${orgId}, ${`Foreign ${Date.now()}`}, 'contacts', '{"and": []}'::jsonb, true, 7) returning id`;
    segmentIds.push(foreign!.id as string);
    expect(await withOrg({ orgId }, (tx) => recomputeSegment(tx, foreign!.id as string))).toBe(7);
  });
});
