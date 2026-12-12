// M11 lane A seed: four saved segments (members computed) and four automations, one switched on, plus a little run
// history so the run log is not empty. All fake demo data; nothing is sent. Messages wait for a person because
// automatic sending is off on every seeded automation.
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { WorkflowGraph } from '@/db/schema/automation';
import type { SegmentDefinition } from '@/modules/segments/definition';
import { whereFor } from '@/modules/segments/sql';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { leads, messageTemplates, pipelines, segments, stages, workflowRuns, workflowRunSteps, workflows } = schema;

export async function seedWorkflows(db: SeedDb, core: CoreSeedResult) {
  const orgId = core.orgId;
  const director = core.userIds.meghna ?? Object.values(core.userIds)[0]!;
  const lokhandwala = core.marketIds.lokhandwala;

  const segs: { name: string; def: SegmentDefinition }[] = [
    { name: 'Hot buyers', def: { match: 'all', rules: [{ field: 'intent', values: ['buy'] }, { field: 'temperature', values: ['hot'] }, { field: 'status', values: ['new', 'open'] }] } },
    { name: 'High score, still open', def: { match: 'all', rules: [{ field: 'score_at_least', value: 70 }, { field: 'status', values: ['new', 'open'] }] } },
    { name: 'Rent seekers up to ₹1 L a month', def: { match: 'all', rules: [{ field: 'intent', values: ['rent'] }, { field: 'budget_at_most', value: 100_000 }, { field: 'status', values: ['new', 'open'] }] } },
    { name: 'Gone quiet for 30 days', def: { match: 'all', rules: [{ field: 'quiet_for_days', value: 30 }, { field: 'status', values: ['open'] }] } },
  ];
  if (lokhandwala) segs.push({ name: 'Lokhandwala buyers', def: { match: 'all', rules: [{ field: 'intent', values: ['buy'] }, { field: 'area', ids: [lokhandwala] }] } });

  const segIds: Record<string, string> = {};
  for (const s of segs) {
    const [row] = await db.insert(segments).values({ organisationId: orgId, createdBy: director, name: s.name, entity: 'leads', definition: s.def, isDynamic: true }).returning({ id: segments.id });
    segIds[s.name] = row!.id;
    const [n] = (await db.execute<{ n: number }>(sql`
      with picked as (
        select distinct on (l.contact_id) l.contact_id, l.id as lead_id from leads l join contacts c on c.id = l.contact_id
        where l.organisation_id = ${orgId} and ${whereFor(s.def)}
        order by l.contact_id, (l.status in ('new', 'open')) desc, l.created_at desc
      ), ins as (
        insert into segment_members (organisation_id, segment_id, contact_id, lead_id) select ${orgId}, ${row!.id}, contact_id, lead_id from picked returning 1
      ) select count(*)::int as n from ins`)) as unknown as { n: number }[];
    await db.update(segments).set({ memberCount: n?.n ?? 0, lastComputedAt: new Date() }).where(eq(segments.id, row!.id));
  }

  const tpl = Object.fromEntries(
    (await db.select({ id: messageTemplates.id, name: messageTemplates.name }).from(messageTemplates).where(and(eq(messageTemplates.organisationId, orgId), inArray(messageTemplates.name, ['inbox_follow_up', 'inbox_visit_reminder', 'new_listing_alert'])))).map((t) => [t.name, t.id]),
  );
  const [visitDone] = await db
    .select({ id: stages.id })
    .from(stages)
    .innerJoin(pipelines, eq(pipelines.id, stages.pipelineId))
    .where(and(eq(stages.organisationId, orgId), eq(stages.key, 'visit_done'), eq(pipelines.name, 'Resale')))
    .limit(1);

  const welcome: WorkflowGraph = {
    nodes: [
      { id: 'trigger', kind: 'trigger', config: { event: 'lead_created' }, position: { x: 0, y: 0 } },
      { id: 'action_1', kind: 'action', config: { type: 'send_template', channel: 'whatsapp', templateId: tpl.inbox_follow_up ?? '' }, position: { x: 0, y: 130 } },
      { id: 'wait_2', kind: 'wait', config: { amount: 1, unit: 'days' }, position: { x: 0, y: 260 } },
      { id: 'condition_3', kind: 'condition', config: { field: 'lead.status', op: 'eq', value: 'new' }, position: { x: 0, y: 390 } },
      { id: 'action_4', kind: 'action', config: { type: 'create_task', title: 'Call back: no reply to the welcome message', taskType: 'callback', dueInHours: 2, assignTo: 'owner' }, position: { x: -140, y: 520 } },
      { id: 'action_5', kind: 'action', config: { type: 'update_field', field: 'temperature', value: 'warm' }, position: { x: 140, y: 520 } },
    ],
    edges: [
      { from: 'trigger', to: 'action_1' },
      { from: 'action_1', to: 'wait_2' },
      { from: 'wait_2', to: 'condition_3' },
      { from: 'condition_3', to: 'action_4', label: 'yes' },
      { from: 'condition_3', to: 'action_5', label: 'no' },
    ],
  };
  const afterVisit: WorkflowGraph = {
    nodes: [
      { id: 'trigger', kind: 'trigger', config: { event: 'visit_completed' }, position: { x: 0, y: 0 } },
      { id: 'wait_1', kind: 'wait', config: { amount: 2, unit: 'hours' }, position: { x: 0, y: 130 } },
      { id: 'action_2', kind: 'action', config: { type: 'create_task', title: 'Ask how the visit went', taskType: 'follow_up', dueInHours: 1, assignTo: 'owner' }, position: { x: 0, y: 260 } },
      { id: 'condition_3', kind: 'condition', config: { field: 'lead.temperature', op: 'eq', value: 'hot' }, position: { x: 0, y: 390 } },
      { id: 'action_4', kind: 'action', config: { type: 'create_task', title: 'Hot after the visit: line up a second viewing', taskType: 'site_visit', dueInHours: 24, assignTo: 'owner' }, position: { x: -140, y: 520 } },
    ],
    edges: [
      { from: 'trigger', to: 'wait_1' },
      { from: 'wait_1', to: 'action_2' },
      { from: 'action_2', to: 'condition_3' },
      { from: 'condition_3', to: 'action_4', label: 'yes' },
    ],
  };
  const reEngage: WorkflowGraph = {
    nodes: [
      { id: 'trigger', kind: 'trigger', config: { event: 'manual' }, position: { x: 0, y: 0 } },
      { id: 'branch_1', kind: 'branch', config: { percentA: 50 }, position: { x: 0, y: 130 } },
      { id: 'action_2', kind: 'action', config: { type: 'send_template', channel: 'whatsapp', templateId: tpl.new_listing_alert ?? '' }, position: { x: -140, y: 260 } },
      { id: 'action_3', kind: 'action', config: { type: 'create_task', title: 'Call to re-engage', taskType: 'callback', dueInHours: 24, assignTo: 'owner' }, position: { x: 140, y: 260 } },
    ],
    edges: [
      { from: 'trigger', to: 'branch_1' },
      { from: 'branch_1', to: 'action_2', label: 'a' },
      { from: 'branch_1', to: 'action_3', label: 'b' },
    ],
  };
  const stageMove: WorkflowGraph = {
    nodes: [
      { id: 'trigger', kind: 'trigger', config: { event: 'stage_changed' }, position: { x: 0, y: 0 } },
      { id: 'action_1', kind: 'action', config: { type: 'update_field', field: 'temperature', value: 'hot' }, position: { x: 0, y: 130 } },
    ],
    edges: [{ from: 'trigger', to: 'action_1' }],
  };

  const rows = await db
    .insert(workflows)
    .values([
      { organisationId: orgId, createdBy: director, name: 'Welcome new enquiries', description: 'WhatsApp hello, then a callback task if the lead has not moved in a day.', status: 'active', trigger: 'lead_created', graph: welcome },
      { organisationId: orgId, createdBy: director, name: 'After a site visit', description: 'Follow up two hours after every visit.', status: 'active', trigger: 'visit_completed', graph: afterVisit },
      { organisationId: orgId, createdBy: director, name: 'Re-engage quiet leads', description: 'A/B test: listing alert or a call. Start it for the Gone quiet segment.', status: 'paused', trigger: 'manual', graph: reEngage },
      { organisationId: orgId, createdBy: director, name: 'Mark hot after a visit', description: 'Draft: sets temperature to hot when a resale lead reaches Site visit done.', status: 'draft', trigger: 'stage_changed', triggerConfig: visitDone ? { stageId: visitDone.id } : {}, graph: stageMove },
    ])
    .returning({ id: workflows.id, name: workflows.name });

  // A little history for the welcome automation: finished runs on recent leads.
  const welcomeId = rows.find((r) => r.name === 'Welcome new enquiries')!.id;
  const recent = await db
    .select({ id: leads.id, contactId: leads.contactId, status: leads.status, createdAt: leads.createdAt })
    .from(leads)
    .where(and(eq(leads.organisationId, orgId), sql`${leads.createdAt} < now() - interval '2 days'`))
    .orderBy(sql`${leads.createdAt} desc`)
    .limit(12);
  let runs = 0;
  for (const l of recent) {
    const started = new Date(l.createdAt.getTime() + 60_000);
    const waited = new Date(started.getTime() + 86_400_000);
    const yes = l.status === 'new';
    const [run] = await db
      .insert(workflowRuns)
      .values({ organisationId: orgId, workflowId: welcomeId, workflowVersion: 1, subjectType: 'lead', subjectId: l.id, status: 'completed', context: { event: 'lead_created', leadId: l.id, contactId: l.contactId }, startedAt: started, finishedAt: waited })
      .returning({ id: workflowRuns.id });
    await db.insert(workflowRunSteps).values([
      { organisationId: orgId, runId: run!.id, nodeId: 'action_1', status: 'completed', output: { held: true }, startedAt: started, finishedAt: started },
      { organisationId: orgId, runId: run!.id, nodeId: 'wait_2', status: 'completed', output: { until: waited.toISOString() }, startedAt: started, finishedAt: waited },
      { organisationId: orgId, runId: run!.id, nodeId: 'condition_3', status: 'completed', output: { result: yes ? 'yes' : 'no' }, startedAt: waited, finishedAt: waited },
      { organisationId: orgId, runId: run!.id, nodeId: yes ? 'action_4' : 'action_5', status: 'completed', output: yes ? { taskId: 'seeded' } : { field: 'temperature', value: 'warm' }, startedAt: waited, finishedAt: waited },
    ]);
    runs++;
  }
  return { segments: segs.length, workflows: rows.length, runs };
}
