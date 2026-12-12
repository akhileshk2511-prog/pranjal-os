// Call transcript pipeline: recording -> STT adapter -> LLM analysis -> transcripts row, AI QA scorecard,
// call summary and a requirement suggestion (both ai_outputs drafts) and a line on the lead timeline.
// Runs from the call.post job when a recording lands, or on demand from the call review page.
import 'server-only';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { aiOutputs, callRecordings, calls, contacts, leads, microMarkets, transcripts, users } from '@/db/schema';
import { assertAiQuota, json, recordAiOutput } from '@/integrations/llm';
import { transcribe, type SttInput } from '@/integrations/stt';
import { recordActivity } from '@/modules/timeline/write';
import type { TimelineItem as ActivityItem } from '@/modules/timeline/types';
import { buildCallPrompt, CALL_PROMPT_VERSION, CALL_SYSTEM, callAnalysisSchema, mockCallAnalysis, qaTotal, talkListen, type CallAnalysis } from './logic';

export interface CallInsight {
  callId: string;
  transcriptId: string;
  summary: string;
  sentiment: CallAnalysis['sentiment'];
  keywords: string[];
  nextStep: string;
  qaTotal: number;
  suggestionId: string | null;
  suggestion: CallAnalysis['extracted'] | null;
  suggestionStatus: string | null;
  provider: string;
}

const HINT_INTENT: Record<string, SttInput['hints']['intent']> = { buy: 'buy', invest: 'buy', rent: 'rent', lease: 'lease', sell: 'sell', let_out: 'let' };

export async function processCallTranscript(
  tx: Tx,
  o: { orgId: string; callId: string; userId?: string | null; force?: boolean },
): Promise<{ insight: CallInsight; activity: ActivityItem | null } | null> {
  const [call] = await tx
    .select({ id: calls.id, leadId: calls.leadId, contactId: calls.contactId, userId: calls.userId, talkSeconds: calls.talkSeconds, durationSeconds: calls.durationSeconds })
    .from(calls)
    .where(eq(calls.id, o.callId))
    .limit(1);
  if (!call) return null;
  const [existing] = await tx.select({ id: transcripts.id }).from(transcripts).where(eq(transcripts.callId, call.id)).limit(1);
  if (existing && !o.force) return { insight: (await callInsight(tx, call.id))!, activity: null };
  const [rec] = await tx.select({ id: callRecordings.id }).from(callRecordings).where(eq(callRecordings.callId, call.id)).orderBy(desc(callRecordings.createdAt)).limit(1);
  if (!rec && !(call.talkSeconds && call.talkSeconds > 0)) return null;

  const [agent] = call.userId ? await tx.select({ name: users.fullName }).from(users).where(eq(users.id, call.userId)).limit(1) : [];
  const [person] = call.contactId ? await tx.select({ first: contacts.firstName, full: contacts.fullName }).from(contacts).where(eq(contacts.id, call.contactId)).limit(1) : [];
  const [lead] = call.leadId
    ? await tx.select({ intent: leads.intent, bhk: leads.bhkMin, budget: leads.budgetMaxPaise, rent: leads.rentMaxPaise, mm: leads.microMarketIds }).from(leads).where(eq(leads.id, call.leadId)).limit(1)
    : [];
  const [area] = lead?.mm.length ? await tx.select({ name: microMarkets.name }).from(microMarkets).where(inArray(microMarkets.id, lead.mm)).limit(1) : [];

  const stt = await transcribe({
    callId: call.id,
    durationSeconds: call.talkSeconds ?? call.durationSeconds ?? 90,
    hints: {
      agentFirstName: agent?.name.split(' ')[0] ?? null,
      clientFirstName: person?.first ?? person?.full.split(' ')[0] ?? null,
      intent: lead ? HINT_INTENT[lead.intent] ?? null : null,
      bhk: lead?.bhk ?? null,
      budgetLakh: lead?.budget ? Math.round(lead.budget / 100 / 100_000) : null,
      rentThousand: lead?.rent ? Math.round(lead.rent / 100 / 1000) : null,
      area: area?.name ?? null,
    },
  });

  await assertAiQuota(tx, o.orgId);
  const r = await json(
    { task: 'call_analysis', promptVersion: CALL_PROMPT_VERSION, system: CALL_SYSTEM, prompt: buildCallPrompt(stt.text), maxTokens: 1500, effort: 'low' },
    { schema: callAnalysisSchema, mock: () => mockCallAnalysis(stt.text) },
  );
  const a = r.data;
  const values = {
    organisationId: o.orgId,
    callId: call.id,
    recordingId: rec?.id ?? null,
    language: stt.language,
    text: stt.text,
    segments: stt.segments,
    summary: a.summary,
    sentiment: a.sentiment,
    talkListenRatio: talkListen(stt.segments),
    keywords: a.keywords,
    extractedRequirement: a.extracted as unknown as Record<string, unknown>,
    model: r.model,
  };
  let transcriptId: string;
  if (existing) {
    await tx.update(transcripts).set({ ...values, updatedAt: new Date() }).where(eq(transcripts.id, existing.id));
    transcriptId = existing.id;
  } else {
    const [t] = await tx.insert(transcripts).values(values).returning({ id: transcripts.id });
    transcriptId = t!.id;
  }
  if (rec) await tx.update(callRecordings).set({ transcriptionStatus: 'done' }).where(eq(callRecordings.id, rec.id));

  // AI QA score is kept as an ai_outputs row, apart from the human qa_scorecards, so the QA queue still shows
  // the call as not yet scored by a person.
  const qa = qaTotal(a.qa);
  await recordAiOutput(tx, {
    orgId: o.orgId,
    userId: o.userId ?? null,
    kind: 'qa_score',
    subjectType: call.leadId ? 'lead' : null,
    subjectId: call.leadId,
    usage: r,
    output: { callId: call.id, scores: qa.scores, total: qa.total },
    inputRefs: [{ table: 'transcripts', id: transcriptId, fields: ['text'] }],
    status: 'auto_applied',
  });

  await recordAiOutput(tx, {
    orgId: o.orgId,
    userId: o.userId ?? null,
    kind: 'call_summary',
    subjectType: call.leadId ? 'lead' : null,
    subjectId: call.leadId,
    usage: r,
    output: { callId: call.id, summary: a.summary, sentiment: a.sentiment, nextStep: a.nextStep },
    inputRefs: [{ table: 'transcripts', id: transcriptId, fields: ['text'] }],
    status: 'auto_applied',
  });
  const hasReq = !!(a.extracted.bhk || a.extracted.budgetLakh || a.extracted.rentThousand);
  if (call.leadId && hasReq) {
    await recordAiOutput(tx, {
      orgId: o.orgId,
      userId: o.userId ?? null,
      kind: 'requirement_extract',
      subjectType: 'lead',
      subjectId: call.leadId,
      usage: r,
      output: { callId: call.id, ...a.extracted },
      inputRefs: [{ table: 'transcripts', id: transcriptId, fields: ['text'] }],
    });
  }
  const activity = call.leadId
    ? await recordActivity(tx, {
        orgId: o.orgId,
        type: 'ai',
        subjectType: 'lead',
        subjectId: call.leadId,
        leadId: call.leadId,
        contactId: call.contactId,
        actorUserId: o.userId ?? null,
        title: `Call summary (${a.sentiment}): ${a.nextStep}`,
        body: a.summary,
        refTable: 'calls',
        refId: call.id,
        touchLead: false,
      })
    : null;
  return { insight: (await callInsight(tx, call.id))!, activity };
}

export async function callInsight(tx: Tx, callId: string): Promise<CallInsight | null> {
  const [t] = await tx
    .select({ id: transcripts.id, summary: transcripts.summary, sentiment: transcripts.sentiment, keywords: transcripts.keywords, model: transcripts.model })
    .from(transcripts)
    .where(eq(transcripts.callId, callId))
    .limit(1);
  if (!t) return null;
  const [qa] = await tx
    .select({ output: aiOutputs.output })
    .from(aiOutputs)
    .where(and(eq(aiOutputs.kind, 'qa_score'), eqJson('callId', callId)))
    .orderBy(desc(aiOutputs.createdAt))
    .limit(1);
  const [cs] = await tx
    .select({ output: aiOutputs.output, provider: aiOutputs.provider })
    .from(aiOutputs)
    .where(and(eq(aiOutputs.kind, 'call_summary'), eqJson('callId', callId)))
    .orderBy(desc(aiOutputs.createdAt))
    .limit(1);
  const [sg] = await tx
    .select({ id: aiOutputs.id, output: aiOutputs.output, status: aiOutputs.status })
    .from(aiOutputs)
    .where(and(eq(aiOutputs.kind, 'requirement_extract'), eqJson('callId', callId)))
    .orderBy(desc(aiOutputs.createdAt))
    .limit(1);
  const ex = sg ? callAnalysisSchema.shape.extracted.safeParse(sg.output) : null;
  return {
    callId,
    transcriptId: t.id,
    summary: t.summary ?? '',
    sentiment: t.sentiment ?? 'neutral',
    keywords: t.keywords,
    nextStep: typeof cs?.output.nextStep === 'string' ? cs.output.nextStep : '',
    qaTotal: typeof qa?.output.total === 'number' ? qa.output.total : 0,
    suggestionId: sg?.id ?? null,
    suggestion: ex?.success ? ex.data : null,
    suggestionStatus: sg?.status ?? null,
    provider: cs?.provider ?? (t.model?.startsWith('mock') ? 'mock' : 'anthropic'),
  };
}

/** output->>'key' = value on ai_outputs. */
function eqJson(key: string, value: string) {
  return sql`${aiOutputs.output}->>${key} = ${value}`;
}
