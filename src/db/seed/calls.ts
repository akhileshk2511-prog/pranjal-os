// M6 seed: call outcomes (dispositions), telephony settings, call rows for the seeded call activities (connected
// ones get a mock recording that is generated on play, so no files are needed), and two calling lists:
// an enquired list assigned to the callers (live) and a cold uploaded list in draft that still needs a
// 140-series caller ID and a DND scrub. All numbers are fake (+91 90000 0XXXX range).
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const { activities, callQueueItems, callQueueMembers, callQueues, callRecordings, calls, contacts, dispositions, leads, organisations } = schema;
type Category = (typeof dispositions.$inferInsert)['category'];

export const DEFAULT_DISPOSITIONS: { key: string; label: string; category: Category; hotkey: string; requiresFollowUp?: boolean; endsQueueItem: boolean; retryAfterMinutes?: number }[] = [
  { key: 'interested', label: 'Interested', category: 'connected_positive', hotkey: '1', requiresFollowUp: true, endsQueueItem: true },
  { key: 'visit_planned', label: 'Site visit booked', category: 'connected_positive', hotkey: '2', endsQueueItem: true },
  { key: 'call_back', label: 'Call back', category: 'callback', hotkey: '3', requiresFollowUp: true, endsQueueItem: false, retryAfterMinutes: 60 },
  { key: 'not_interested', label: 'Not interested', category: 'connected_negative', hotkey: '4', endsQueueItem: true },
  { key: 'no_answer', label: 'No answer', category: 'not_connected', hotkey: '5', endsQueueItem: false, retryAfterMinutes: 120 },
  { key: 'busy', label: 'Busy', category: 'not_connected', hotkey: '6', endsQueueItem: false, retryAfterMinutes: 30 },
  { key: 'switched_off', label: 'Switched off', category: 'not_connected', hotkey: '7', endsQueueItem: false, retryAfterMinutes: 240 },
  { key: 'wrong_number', label: 'Wrong number', category: 'wrong_number', hotkey: '8', endsQueueItem: true },
  { key: 'dnd', label: 'Do not call', category: 'dnd', hotkey: '9', endsQueueItem: true },
];

export async function seedCalls(db: SeedDb, core: CoreSeedResult) {
  const orgId = core.orgId;
  const callers = ['caller1', 'caller2', 'caller3', 'caller4', 'caller5'].map((k) => core.userIds[k]).filter((x): x is string => !!x);
  const manager = core.userIds.meghna ?? callers[0] ?? null;

  // 1. Dispositions
  const disp = await db
    .insert(dispositions)
    .values(DEFAULT_DISPOSITIONS.map((d, i) => ({ organisationId: orgId, key: d.key, label: d.label, category: d.category, hotkey: d.hotkey, requiresFollowUp: d.requiresFollowUp ?? false, endsQueueItem: d.endsQueueItem, retryAfterMinutes: d.retryAfterMinutes ?? null, position: i + 1 })))
    .returning({ id: dispositions.id, key: dispositions.key, label: dispositions.label });
  const dispByKey = new Map(disp.map((d) => [d.key, d]));

  // 2. Telephony settings: demo caller IDs (fake Mumbai landline pool and a fake 140-series number)
  await db
    .update(organisations)
    .set({ settings: sql`${organisations.settings} || ${JSON.stringify({ telephony: { callerId: '+912240000100', promoCallerId: '1409000001', instaCall: false, record: true } })}::jsonb` })
    .where(eq(organisations.id, orgId));

  // 3. Calls for the seeded call activities
  const acts = await db
    .select({ id: activities.id, leadId: activities.leadId, contactId: activities.contactId, actor: activities.actorUserId, meta: activities.meta, at: activities.occurredAt, phone: contacts.primaryPhone })
    .from(activities)
    .leftJoin(contacts, eq(contacts.id, activities.contactId))
    .where(and(eq(activities.organisationId, orgId), eq(activities.type, 'call'), isNull(activities.refId)));
  let recorded = 0;
  const CHUNK = 300;
  for (let i = 0; i < acts.length; i += CHUNK) {
    const slice = acts.slice(i, i + CHUNK);
    const rows = slice.map((a) => {
      const m = a.meta as { durationSeconds?: number; disposition?: string; direction?: 'inbound' | 'outbound' };
      const dur = Number(m.durationSeconds ?? 0);
      const connected = dur > 0;
      const d = dispByKey.get(m.disposition ?? (connected ? 'interested' : 'no_answer'));
      return {
        organisationId: orgId,
        leadId: a.leadId,
        contactId: a.contactId,
        userId: a.actor,
        direction: m.direction ?? ('outbound' as const),
        status: connected ? ('completed' as const) : ('no_answer' as const),
        provider: 'mock' as const,
        providerCallId: `mock_seed_${a.id}`,
        fromNumber: '+912240000100',
        toNumber: a.phone,
        masked: true,
        startedAt: a.at,
        answeredAt: connected ? new Date(a.at.getTime() + 8000) : null,
        endedAt: new Date(a.at.getTime() + (connected ? dur + 8 : 30) * 1000),
        durationSeconds: connected ? dur + 8 : 30,
        talkSeconds: dur,
        dispositionId: d?.id ?? null,
        createdAt: a.at,
        _act: a,
        _disp: d,
      };
    });
    const inserted = await db
      .insert(calls)
      .values(rows.map(({ _act: _a, _disp: _d, ...r }) => r))
      .returning({ id: calls.id, status: calls.status, talk: calls.talkSeconds });
    const recs: (typeof callRecordings.$inferInsert)[] = [];
    const updates: { actId: string; meta: Record<string, unknown> }[] = [];
    inserted.forEach((c, j) => {
      const r = rows[j]!;
      const hasRec = c.status === 'completed';
      if (hasRec) recs.push({ organisationId: orgId, callId: c.id, providerUrl: `mock://recording/mock_seed_${r._act.id}?seconds=${c.talk}`, durationSeconds: c.talk, transcriptionStatus: 'pending', createdAt: r.createdAt });
      updates.push({
        actId: r._act.id,
        meta: {
          ...(r._act.meta as Record<string, unknown>),
          callId: c.id,
          status: c.status,
          outcome: hasRec ? 'connected' : 'no_answer',
          talkSec: c.talk,
          ...(r._disp ? { disposition: r._disp.key, dispositionLabel: r._disp.label } : {}),
          ...(hasRec ? { recordingUrl: `/api/calls/${c.id}/recording`, recordingSec: c.talk } : {}),
        },
      });
    });
    if (recs.length) await db.insert(callRecordings).values(recs);
    recorded += recs.length;
    const ids = updates.map((u) => u.actId);
    const callIds = inserted.map((c) => c.id);
    const metas = updates.map((u) => JSON.stringify(u.meta));
    const arr = (xs: string[], t: 'uuid' | 'text') => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::${sql.raw(t)}[]`;
    await db.execute(sql`
      update activities a set ref_table = 'calls', ref_id = v.call_id, meta = v.meta::jsonb
      from (select unnest(${arr(ids, 'uuid')}) as id, unnest(${arr(callIds, 'uuid')}) as call_id, unnest(${arr(metas, 'text')}) as meta) v
      where a.id = v.id`);
  }

  // 4a. Enquired list: 50 open leads never contacted, split between the callers, live
  const fresh = await db
    .select({ leadId: leads.id, contactId: leads.contactId, phone: contacts.primaryPhone })
    .from(leads)
    .innerJoin(contacts, eq(contacts.id, leads.contactId))
    .where(and(eq(leads.organisationId, orgId), inArray(leads.status, ['new', 'open']), isNull(leads.deletedAt)))
    .orderBy(sql`${leads.firstContactedAt} is not null`, sql`${leads.score} desc`)
    .limit(50);
  const [enq] = await db
    .insert(callQueues)
    .values({ organisationId: orgId, createdBy: manager, name: 'New enquiries, first call', mode: 'preview', listKind: 'enquired', dndScrub: 'not_required', status: 'active', retryRules: { maxAttempts: 3, byDisposition: {} }, stats: { total: fresh.length, done: 0, connects: 0 } })
    .returning({ id: callQueues.id });
  if (callers.length) await db.insert(callQueueMembers).values(callers.map((u) => ({ organisationId: orgId, queueId: enq!.id, userId: u, dailyTarget: 60 })));
  if (fresh.length) {
    await db.insert(callQueueItems).values(
      fresh.filter((f) => f.phone).map((f, i) => ({ organisationId: orgId, queueId: enq!.id, leadId: f.leadId, contactId: f.contactId, phone: f.phone!, priority: 50 - i, assignedUserId: callers.length ? callers[i % callers.length]! : null })),
    );
  }

  // 4b. Cold list: 30 uploaded numbers (+91 90000 08001 to 08030), draft until a 140-series ID and a DND scrub
  const [cold] = await db
    .insert(callQueues)
    .values({ organisationId: orgId, createdBy: manager, name: 'Oshiwara owners, cold outreach', mode: 'power', listKind: 'cold', uses140Series: false, dndScrub: 'pending', status: 'draft', retryRules: { maxAttempts: 2, byDisposition: { no_answer: 240 } }, filterDefinition: { kind: 'upload' }, stats: { total: 30, done: 0, connects: 0 } })
    .returning({ id: callQueues.id });
  if (callers.length) await db.insert(callQueueMembers).values(callers.slice(0, 2).map((u) => ({ organisationId: orgId, queueId: cold!.id, userId: u })));
  await db.insert(callQueueItems).values(Array.from({ length: 30 }, (_, i) => ({ organisationId: orgId, queueId: cold!.id, phone: `+9190000${String(8001 + i).padStart(5, '0')}` })));

  return { dispositions: disp.length, calls: acts.length, recordings: recorded, queues: 2 };
}
