// Read side for pipelines: board data, one card (realtime refresh), settings and calendar.
import 'server-only';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { leadSources, lostReasons, microMarkets, pipelines, stages, users } from '@/db/schema';
import type { Session } from '@/lib/auth/types';
import { scopeWhere } from '@/lib/rbac';
import { isRequiredFieldKey } from './fields';
import { leadValuePaise } from './service';
import type { BoardCard, BoardData, CalendarItem, LostReasonDTO, PipelineDTO, StageDTO } from './types';

export const CLOSED_LIMIT = 50;

export async function listPipelines(tx: Tx): Promise<PipelineDTO[]> {
  const ps = await tx
    .select()
    .from(pipelines)
    .where(isNull(pipelines.deletedAt))
    .orderBy(asc(pipelines.position), asc(pipelines.name));
  const ss = await tx.select().from(stages).where(isNull(stages.deletedAt)).orderBy(asc(stages.position));
  return ps.map((p) => ({
    id: p.id,
    name: p.name,
    dealType: p.dealType,
    isDefault: p.isDefault,
    position: p.position,
    revivalRules: p.revivalRules ?? {},
    stages: ss.filter((s) => s.pipelineId === p.id).map(toStageDTO),
  }));
}

export function toStageDTO(s: typeof stages.$inferSelect): StageDTO {
  return {
    id: s.id,
    key: s.key,
    name: s.name,
    category: s.category,
    position: s.position,
    probability: s.probability,
    color: s.color,
    requiredFields: s.requiredFields.filter(isRequiredFieldKey),
    slaMinutes: s.slaMinutes,
    isActive: s.isActive,
  };
}

export async function listLostReasons(tx: Tx, includeInactive = false): Promise<LostReasonDTO[]> {
  const rows = await tx
    .select()
    .from(lostReasons)
    .where(includeInactive ? isNull(lostReasons.deletedAt) : and(isNull(lostReasons.deletedAt), eq(lostReasons.isActive, true)))
    .orderBy(asc(lostReasons.position), asc(lostReasons.name));
  return rows.map((r) => ({ id: r.id, name: r.name, dealTypes: r.dealTypes, position: r.position, isActive: r.isActive }));
}

interface CardRow extends Record<string, unknown> {
  id: string;
  code: string;
  stage_id: string;
  version: number;
  name: string;
  status: string;
  temperature: 'hot' | 'warm' | 'cold';
  score: number;
  intent: string;
  segment: string;
  bhk_min: string | null;
  bhk_max: string | null;
  budget_max_paise: string | null;
  rent_max_paise: string | null;
  micro_market_ids: string[];
  localities: string[] | null;
  source_key: string;
  source_name: string;
  owner_user_id: string | null;
  owner_name: string | null;
  owner_avatar_url: string | null;
  stage_entered_at: Date | string;
  next_task_title: string | null;
  next_task_due_at: Date | string | null;
  next_follow_up_at: Date | string | null;
  move_in_by: string | null;
  possession: string | null;
  financing: string | null;
  custom_fields: Record<string, unknown> | null;
  created_at: Date | string;
  updated_at: Date | string;
  rn: number;
}

const iso = (v: Date | string | null): string | null => (v == null ? null : new Date(v).toISOString());
const n = (v: string | number | null): number | null => (v == null ? null : Number(v));

function toCard(r: CardRow): BoardCard {
  const budget = n(r.budget_max_paise);
  const rent = n(r.rent_max_paise);
  const custom = r.custom_fields ?? {};
  return {
    id: r.id,
    code: r.code,
    stageId: r.stage_id,
    version: r.version,
    name: r.name,
    status: r.status,
    temperature: r.temperature,
    score: r.score,
    intent: r.intent,
    segment: r.segment,
    bhkMin: n(r.bhk_min),
    bhkMax: n(r.bhk_max),
    budgetMaxPaise: budget,
    rentMaxPaise: rent,
    valuePaise: leadValuePaise({ budgetMaxPaise: budget, rentMaxPaise: rent, customFields: custom }),
    microMarketIds: r.micro_market_ids ?? [],
    localities: r.localities ?? [],
    sourceKey: r.source_key,
    sourceName: r.source_name,
    ownerUserId: r.owner_user_id,
    ownerName: r.owner_name,
    ownerAvatarUrl: r.owner_avatar_url,
    stageEnteredAt: iso(r.stage_entered_at)!,
    nextTaskTitle: r.next_task_title,
    nextTaskDueAt: iso(r.next_task_due_at),
    nextFollowUpAt: iso(r.next_follow_up_at),
    moveInBy: r.move_in_by,
    possession: r.possession,
    financing: r.financing,
    customFields: custom,
    createdAt: iso(r.created_at)!,
    updatedAt: iso(r.updated_at)!,
  };
}

/** One query for the whole board. Won and lost columns keep only the newest CLOSED_LIMIT cards. */
async function cardRows(tx: Tx, session: Session, where: ReturnType<typeof sql>): Promise<BoardCard[]> {
  const scope = scopeWhere(session, 'leads', 'view', sql.raw('l.owner_user_id') as never) ?? sql`true`;
  const rows = await tx.execute<CardRow>(sql`
    select * from (
      select l.id, l.code, l.stage_id, l.version, c.full_name as name, l.status, l.temperature, l.score, l.intent, l.segment,
        l.bhk_min, l.bhk_max, l.budget_max_paise, l.rent_max_paise, l.micro_market_ids,
        (select array_agg(mm.name order by mm.name) from micro_markets mm where mm.id = any(l.micro_market_ids)) as localities,
        ls.key as source_key, ls.name as source_name,
        l.owner_user_id, u.full_name as owner_name, u.avatar_url as owner_avatar_url,
        coalesce((select max(h.created_at) from stage_history h where h.lead_id = l.id and h.to_stage_id = l.stage_id), l.created_at) as stage_entered_at,
        nt.title as next_task_title, nt.due_at as next_task_due_at,
        l.next_follow_up_at, l.move_in_by::text as move_in_by, l.possession::text as possession, l.financing::text as financing,
        l.custom_fields, l.created_at, l.updated_at,
        row_number() over (partition by l.stage_id order by l.updated_at desc) as rn,
        s.category as stage_category
      from leads l
      join contacts c on c.id = l.contact_id
      join lead_sources ls on ls.id = l.source_id
      join stages s on s.id = l.stage_id
      left join users u on u.id = l.owner_user_id
      left join lateral (
        select t.title, t.due_at from tasks t
        where t.lead_id = l.id and t.status = 'open' and t.deleted_at is null
        order by t.due_at asc nulls last limit 1
      ) nt on true
      where l.deleted_at is null and ${where} and ${scope}
    ) x
    where x.stage_category = 'open' or x.rn <= ${CLOSED_LIMIT}
    order by x.updated_at desc`);
  return (rows as unknown as CardRow[]).map(toCard);
}

export async function boardData(tx: Tx, session: Session, pipelineId: string | null): Promise<BoardData | null> {
  const all = await listPipelines(tx);
  const pipeline = all.find((p) => p.id === pipelineId) ?? all.find((p) => p.isDefault && p.dealType === 'rental') ?? all[0];
  if (!pipeline) return null;
  const [cards, reasons, owners, sources, markets] = await Promise.all([
    cardRows(tx, session, sql`l.pipeline_id = ${pipeline.id}`),
    listLostReasons(tx),
    tx.select({ id: users.id, name: users.fullName }).from(users).where(and(isNull(users.deletedAt), eq(users.isActive, true))).orderBy(asc(users.fullName)),
    tx.select({ key: leadSources.key, name: leadSources.name }).from(leadSources).where(isNull(leadSources.deletedAt)).orderBy(asc(leadSources.name)),
    tx.select({ id: microMarkets.id, name: microMarkets.name }).from(microMarkets).where(isNull(microMarkets.deletedAt)).orderBy(asc(microMarkets.name)),
  ]);
  return { pipeline, cards, lostReasons: reasons, owners, sources, microMarkets: markets, closedLimit: CLOSED_LIMIT };
}

/** Single card, used when a realtime event names a lead the client has not got yet. Null if out of scope. */
export async function boardCard(tx: Tx, session: Session, leadId: string): Promise<(BoardCard & { pipelineId: string }) | null> {
  const [card] = await cardRows(tx, session, sql`l.id = ${leadId}`);
  if (!card) return null;
  const r = await tx.execute<{ pipeline_id: string }>(sql`select pipeline_id from leads where id = ${leadId}`);
  const pid = (r as unknown as { pipeline_id: string }[])[0]?.pipeline_id;
  return pid ? { ...card, pipelineId: pid } : null;
}

/** Tasks, visits and follow-ups in a window, scoped to what the user may see. */
export async function calendarItems(tx: Tx, session: Session, fromIso: string, toIso: string, mineOnly: boolean): Promise<CalendarItem[]> {
  const taskScope = mineOnly ? sql`t.assignee_id = ${session.userId}` : (scopeWhere(session, 'tasks', 'view', sql.raw('t.assignee_id') as never) ?? sql`true`);
  const visitScope = mineOnly ? sql`v.agent_user_id = ${session.userId}` : (scopeWhere(session, 'visits', 'view', sql.raw('v.agent_user_id') as never) ?? sql`true`);
  const leadScope = mineOnly ? sql`l.owner_user_id = ${session.userId}` : (scopeWhere(session, 'leads', 'view', sql.raw('l.owner_user_id') as never) ?? sql`true`);
  const rows = await tx.execute<{
    id: string; kind: CalendarItem['kind']; title: string; start: Date | string; end: Date | string | null;
    lead_id: string | null; lead_code: string | null; assignee_name: string | null; status: string; editable: boolean;
  }>(sql`
    select t.id, 'task' as kind, t.title, t.due_at as start, null::timestamptz as "end", t.lead_id, l.code as lead_code,
      u.full_name as assignee_name, t.status::text as status, (t.status = 'open') as editable
    from tasks t left join leads l on l.id = t.lead_id left join users u on u.id = t.assignee_id
    where t.deleted_at is null and t.due_at >= ${fromIso}::timestamptz and t.due_at < ${toIso}::timestamptz and ${taskScope}
    union all
    select v.id, 'visit', coalesce('Visit: ' || c.full_name, 'Site visit'), v.scheduled_start, v.scheduled_end, v.lead_id, l.code,
      u.full_name, v.status::text, (v.status = 'scheduled')
    from visits v join contacts c on c.id = v.contact_id left join leads l on l.id = v.lead_id left join users u on u.id = v.agent_user_id
    where v.deleted_at is null and v.scheduled_start >= ${fromIso}::timestamptz and v.scheduled_start < ${toIso}::timestamptz and ${visitScope}
    union all
    select l.id, 'follow_up', 'Follow up: ' || c.full_name, l.next_follow_up_at, null, l.id, l.code, u.full_name, l.status::text,
      (l.status in ('new', 'open'))
    from leads l join contacts c on c.id = l.contact_id left join users u on u.id = l.owner_user_id
    where l.deleted_at is null and l.next_follow_up_at >= ${fromIso}::timestamptz and l.next_follow_up_at < ${toIso}::timestamptz and ${leadScope}
    order by 4 asc
    limit 2000`);
  return (rows as unknown as Array<Record<string, unknown>>).map((r) => ({
    id: r.id as string,
    kind: r.kind as CalendarItem['kind'],
    title: r.title as string,
    start: new Date(r.start as string).toISOString(),
    end: r.end ? new Date(r.end as string).toISOString() : null,
    leadId: (r.lead_id as string | null) ?? null,
    leadCode: (r.lead_code as string | null) ?? null,
    assigneeName: (r.assignee_name as string | null) ?? null,
    status: r.status as string,
    editable: Boolean(r.editable),
  }));
}
