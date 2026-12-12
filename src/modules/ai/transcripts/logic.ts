// Call analysis from a transcript: summary, extracted requirement, sentiment and an AI QA score. Pure.
import { z } from 'zod';

export const CALL_PROMPT_VERSION = 'call-analysis.v1';

export const QA_CRITERIA = [
  { key: 'greeting', label: 'Greeting and introduction', max: 2 },
  { key: 'discovery', label: 'Asked about budget, size and area', max: 3 },
  { key: 'objection', label: 'Handled concerns', max: 2 },
  { key: 'next_step', label: 'Agreed a clear next step', max: 3 },
] as const;
export const QA_MAX = QA_CRITERIA.reduce((s, c) => s + c.max, 0);

export const callAnalysisSchema = z.object({
  summary: z.string().min(10).max(600),
  sentiment: z.enum(['positive', 'neutral', 'negative', 'mixed']),
  keywords: z.array(z.string().max(40)).max(10),
  nextStep: z.string().max(200),
  extracted: z.object({
    intent: z.enum(['buy', 'rent', 'lease']).nullable(),
    bhk: z.number().int().min(1).max(10).nullable(),
    budgetLakh: z.number().min(1).max(100_000).nullable(),
    rentThousand: z.number().min(1).max(10_000).nullable(),
    areas: z.array(z.string().max(60)).max(5),
  }),
  qa: z
    .array(z.object({ criterion: z.enum(QA_CRITERIA.map((c) => c.key) as [string, ...string[]]), score: z.number().int().min(0).max(3), note: z.string().max(160) }))
    .max(QA_CRITERIA.length),
});
export type CallAnalysis = z.infer<typeof callAnalysisSchema>;

export const CALL_SYSTEM =
  'You review sales calls of a Mumbai property brokerage. From the transcript, write a two sentence factual summary ' +
  '(plain English, no em dashes), the client sentiment, up to ten keywords, the agreed next step, the requirement the ' +
  'client stated (only what was said, null when not said; budgets in lakh, rents in thousands per month) and a QA ' +
  `score per criterion: ${QA_CRITERIA.map((c) => `${c.key} (0 to ${c.max}): ${c.label}`).join('; ')}.`;

export function buildCallPrompt(transcript: string): string {
  return `Transcript:\n${transcript.slice(0, 12_000)}`;
}

/** Rough talk/listen ratio (agent words over client words). */
export function talkListen(segments: { speaker: 'agent' | 'client'; text: string }[]): number | null {
  let a = 0;
  let c = 0;
  for (const s of segments) {
    const n = s.text.split(/\s+/).filter(Boolean).length;
    if (s.speaker === 'agent') a += n;
    else c += n;
  }
  return c ? Math.round((a / c) * 100) / 100 : null;
}

const KNOWN_AREAS = ['Andheri West', 'Andheri East', 'Lokhandwala', 'Versova', 'Oshiwara', 'Juhu', 'Jogeshwari', 'Goregaon', 'Santacruz', 'Bandra', 'Malad'];

/** Deterministic offline analysis read straight from the transcript text. */
export function mockCallAnalysis(transcript: string): CallAnalysis {
  const t = transcript;
  const lower = t.toLowerCase();
  const bhk = /(\d)\s*bhk/i.exec(t);
  const crore = /(\d+(?:\.\d+)?)\s*crore/i.exec(t);
  const lakh = /(\d+(?:\.\d+)?)\s*lakh/i.exec(t);
  const rent = /(\d+)\s*thousand a month/i.exec(t);
  const renting = /to rent|a month/.test(lower);
  const areas = KNOWN_AREAS.filter((a) => lower.includes(a.toLowerCase())).slice(0, 3);
  const thinking = /let me think|call you back/.test(lower);
  const concern = /worried|too small|too high|not too high/.test(lower);
  const visitAgreed = /saturday|sunday|weekend works|works, please send/.test(lower) && !thinking;
  const sentiment: CallAnalysis['sentiment'] = thinking ? (concern ? 'mixed' : 'neutral') : concern ? 'mixed' : 'positive';
  const keywords = [bhk ? `${bhk[1]} BHK` : null, ...areas, /parking/.test(lower) ? 'parking' : null, /deposit/.test(lower) ? 'deposit' : null, /maintenance/.test(lower) ? 'maintenance' : null, /station/.test(lower) ? 'near station' : null, /visit/.test(lower) ? 'site visit' : null].filter(
    (k): k is string => !!k,
  );
  const want = `${bhk ? `${bhk[1]} BHK` : 'a home'} ${renting ? 'to rent' : 'to buy'}${areas.length ? ` in ${areas.join(', ')}` : ''}`;
  const nextStep = visitAgreed ? 'Site visit this weekend; share options on WhatsApp' : thinking ? 'Client will call back; follow up in two days' : 'Share options on WhatsApp';
  return {
    summary: `The client wants ${want}${rent ? `, around ${rent[1]} thousand a month` : crore ? `, around ${crore[1]} crore` : lakh ? `, around ${lakh[1]} lakh` : ''}. ${visitAgreed ? 'A site visit was agreed for the weekend.' : thinking ? 'The client wants time to think before a visit.' : 'Options will be shared next.'}`,
    sentiment,
    keywords: keywords.slice(0, 10),
    nextStep,
    extracted: {
      intent: renting ? 'rent' : bhk || crore || lakh ? 'buy' : null,
      bhk: bhk ? Number(bhk[1]) : null,
      budgetLakh: renting ? null : crore ? Math.round(Number(crore[1]) * 100) : lakh ? Number(lakh[1]) : null,
      rentThousand: rent ? Number(rent[1]) : null,
      areas,
    },
    qa: [
      { criterion: 'greeting', score: /this is .* from/.test(lower) ? 2 : 1, note: /good time to talk/.test(lower) ? 'Introduced self and asked if it was a good time.' : 'Introduction was brief.' },
      { criterion: 'discovery', score: [/budget/, /bhk/, /area|west|east/].filter((r) => r.test(lower)).length, note: 'Checked budget, size and area.' },
      { criterion: 'objection', score: concern ? (/understood/.test(lower) ? 2 : 1) : 2, note: concern ? 'Acknowledged the concern and moved to options.' : 'No concerns raised.' },
      { criterion: 'next_step', score: visitAgreed ? 3 : thinking ? 1 : 2, note: visitAgreed ? 'Visit agreed with a day.' : thinking ? 'No firm next step; set a follow up.' : 'Next step agreed.' },
    ],
  };
}

/** Clamps each score to its criterion maximum and totals them. */
export function qaTotal(qa: CallAnalysis['qa']): { scores: { criterion: string; score: number; max: number; note: string }[]; total: number } {
  const scores = QA_CRITERIA.map((c) => {
    const s = qa.find((q) => q.criterion === c.key);
    return { criterion: c.label, score: Math.min(c.max, Math.max(0, s?.score ?? 0)), max: c.max, note: s?.note ?? '' };
  });
  return { scores, total: scores.reduce((a, s) => a + s.score, 0) };
}

/** Lead field changes the agent can accept from an extraction. Only fields that were actually said. */
export function requirementPatch(x: CallAnalysis['extracted']): { bhkMin?: number; bhkMax?: number; budgetMaxPaise?: number; rentMaxPaise?: number } {
  const p: { bhkMin?: number; bhkMax?: number; budgetMaxPaise?: number; rentMaxPaise?: number } = {};
  if (x.bhk) {
    p.bhkMin = x.bhk;
    p.bhkMax = x.bhk;
  }
  if (x.budgetLakh) p.budgetMaxPaise = Math.round(x.budgetLakh * 100_000 * 100);
  if (x.rentThousand) p.rentMaxPaise = Math.round(x.rentThousand * 1000 * 100);
  return p;
}
