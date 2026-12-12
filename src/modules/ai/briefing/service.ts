// Daily briefing per person: facts from the CRM (counts and codes only, never phone numbers), turned into a short
// note by the LLM (offline: composeBriefing). Stored in ai_outputs, shown on My day, sent by the WhatsApp mock.
import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ownerDb, withOrg, type Tx } from '@/db/client';
import { aiOutputs } from '@/db/schema';
import { assertAiQuota, json, llmMode, LlmError, recordAiOutput, type LlmUsage } from '@/integrations/llm';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { notify } from '@/modules/tasks/notify';
import { sessionForUserId } from '@/modules/mcp/principal';
import { briefingText, composeBriefing, type Briefing, type BriefingFacts } from './compose';

export const BRIEFING_PROMPT_VERSION = 'briefing-v1';

const briefingSchema = z.object({
  headline: z.string().min(1).max(160),
  points: z.array(z.string().min(1).max(240)).max(8),
  focus: z.string().min(1).max(200),
});

type Row = Record<string, unknown>;

export async function gatherFacts(tx: Tx, session: Session, at = new Date()): Promise<BriefingFacts> {
  const u = session.userId;
  const now = at.toISOString();
  const d0 = sql`(date_trunc('day', ${now}::timestamptz at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`;
  const [counts] = (await tx.execute(sql`
    select
      (select count(*) from tasks t where t.assignee_id = ${u} and t.deleted_at is null and t.status in ('open','snoozed') and t.due_at >= ${d0} and t.due_at < ${d0} + interval '1 day')::int as due_today,
      (select count(*) from tasks t where t.assignee_id = ${u} and t.deleted_at is null and t.status in ('open','snoozed') and t.due_at < ${d0})::int as overdue,
      (select count(*) from leads l where l.owner_user_id = ${u} and l.deleted_at is null and l.created_at >= ${d0} - interval '1 day')::int as new_leads,
      (select count(*) from leads l where l.owner_user_id = ${u} and l.deleted_at is null and l.sla_breached and l.status in ('new','open'))::int as breaches
  `)) as unknown as Row[];
  const visits = (await tx.execute(sql`
    select v.code, to_char(v.scheduled_start at time zone 'Asia/Kolkata', 'HH12:MI AM') as time, coalesce(c.full_name, 'a client') as lead
    from visits v left join contacts c on c.id = v.contact_id
    where v.agent_user_id = ${u} and v.deleted_at is null and v.status in ('scheduled','confirmed','rescheduled','requested')
      and v.scheduled_start >= ${d0} and v.scheduled_start < ${d0} + interval '1 day'
    order by v.scheduled_start limit 10`)) as unknown as Row[];
  const quiet = (await tx.execute(sql`
    select l.code, c.full_name as name, extract(day from ${now}::timestamptz - coalesce(l.last_activity_at, l.created_at))::int as days
    from leads l join contacts c on c.id = l.contact_id
    where l.owner_user_id = ${u} and l.deleted_at is null and l.temperature = 'hot' and l.status in ('new','open')
      and coalesce(l.last_activity_at, l.created_at) < ${now}::timestamptz - interval '3 days'
    order by coalesce(l.last_activity_at, l.created_at) limit 5`)) as unknown as Row[];
  const renewals = (await tx.execute(sql`
    select le.code, (le.end_date - (${now}::timestamptz at time zone 'Asia/Kolkata')::date)::int as days
    from leases le
    where le.agent_user_id = ${u} and le.deleted_at is null and le.status in ('active','notice_period')
      and le.end_date between (${now}::timestamptz at time zone 'Asia/Kolkata')::date and (${now}::timestamptz at time zone 'Asia/Kolkata')::date + 30
    order by le.end_date limit 10`)) as unknown as Row[];
  return {
    firstName: session.fullName.split(' ')[0] ?? session.fullName,
    visitsToday: visits.map((v) => ({ code: String(v.code), time: String(v.time).replace(/^0/, ''), lead: String(v.lead) })),
    tasksDueToday: Number(counts?.due_today ?? 0),
    tasksOverdue: Number(counts?.overdue ?? 0),
    newLeads: Number(counts?.new_leads ?? 0),
    slaBreaches: Number(counts?.breaches ?? 0),
    hotQuiet: quiet.map((q) => ({ code: String(q.code), name: String(q.name), days: Number(q.days) })),
    renewalsSoon: renewals.map((r) => ({ code: String(r.code), days: Number(r.days) })),
  };
}

export interface StoredBriefing {
  id: string;
  briefing: Briefing;
  createdAt: string;
  provider: string;
}

/** Makes and stores today's briefing for the session's user. */
export async function makeBriefingTx(tx: Tx, session: Session, now = new Date()): Promise<StoredBriefing> {
  if (llmMode() === 'live') await assertAiQuota(tx, session.orgId);
  const facts = await gatherFacts(tx, session, now);
  const offline = composeBriefing(facts);
  let briefing = offline;
  let usage: LlmUsage = { provider: 'mock', model: 'composer', tokensIn: 0, tokensOut: 0, latencyMs: 0, promptVersion: BRIEFING_PROMPT_VERSION };
  try {
    const r = await json(
      {
        task: 'daily_briefing', promptVersion: BRIEFING_PROMPT_VERSION, effort: 'low', maxTokens: 600,
        system: 'Write a short, friendly morning briefing for a Mumbai real estate agent from these facts. Plain English, no dashes as punctuation, no invented facts, Indian time format. At most 6 points.',
        prompt: JSON.stringify(facts),
      },
      { schema: briefingSchema, mock: () => offline },
    );
    briefing = r.data;
    usage = r;
  } catch (err) {
    if (err instanceof LlmError && err.code === 'rate_limited') throw err;
  }
  const id = await recordAiOutput(tx, {
    orgId: session.orgId, userId: session.userId, kind: 'daily_briefing', subjectType: null, subjectId: null, usage,
    output: { briefing, facts: { ...facts, firstName: undefined } }, status: 'auto_applied',
  });
  return { id, briefing, createdAt: now.toISOString(), provider: usage.provider };
}

/** Latest briefing for this person made today (IST), or null. */
export async function latestBriefingTx(tx: Tx, session: Session): Promise<StoredBriefing | null> {
  const [row] = await tx
    .select({ id: aiOutputs.id, output: aiOutputs.output, createdAt: aiOutputs.createdAt, provider: aiOutputs.provider })
    .from(aiOutputs)
    .where(and(
      eq(aiOutputs.kind, 'daily_briefing'), eq(aiOutputs.createdBy, session.userId),
      sql`${aiOutputs.createdAt} >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`,
    ))
    .orderBy(desc(aiOutputs.createdAt))
    .limit(1);
  if (!row) return null;
  const b = (row.output as { briefing?: Briefing }).briefing;
  if (!b) return null;
  return { id: row.id, briefing: b, createdAt: row.createdAt.toISOString(), provider: row.provider ?? 'mock' };
}

export async function latestBriefing(session: Session): Promise<StoredBriefing | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, (tx) => latestBriefingTx(tx, session));
}

/** Morning job: one briefing per active person who works leads, sent in-app and on WhatsApp (mock). */
export async function briefingDaily(now = new Date()): Promise<number> {
  const people = (await ownerDb().execute(sql`
    select u.id, u.organisation_id from users u
    where u.deleted_at is null and u.is_active
      and not exists (select 1 from ai_outputs a where a.created_by = u.id and a.kind = 'daily_briefing'
        and a.created_at >= (date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'))`)) as unknown as { id: string; organisation_id: string }[];
  let sent = 0;
  for (const p of people) {
    const session = await sessionForUserId(p.id, p.organisation_id, 'job:briefing');
    if (!session || !can(session, 'leads', 'view')) continue;
    try {
      await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
        const b = await makeBriefingTx(tx, session, now);
        await notify(tx, {
          orgId: session.orgId, userId: session.userId, type: 'ai.briefing', title: b.briefing.headline,
          body: briefingText(b.briefing).slice(0, 900), url: '/app', channels: ['in_app', 'whatsapp'],
        });
      });
      sent++;
    } catch (err) {
      if (err instanceof LlmError && err.code === 'rate_limited') break;
      console.error('[briefing] failed for user', p.id, err);
    }
  }
  return sent;
}
