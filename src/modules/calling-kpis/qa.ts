// QA scorecards (pure): the default checklist and scoring maths. Managers score a call against these criteria.
export interface QaCriterion {
  key: string;
  label: string;
  hint: string;
  max: number;
}

export const QA_CHECKLIST: QaCriterion[] = [
  { key: 'greeting', label: 'Opening and introduction', hint: 'Greets by name, says who they are and why they are calling', max: 5 },
  { key: 'discovery', label: 'Requirement discovery', hint: 'Asks BHK, budget, localities, move-in and who decides', max: 10 },
  { key: 'listening', label: 'Listening', hint: 'Lets the lead talk, does not interrupt, plays back what they heard', max: 5 },
  { key: 'objections', label: 'Objection handling', hint: 'Acknowledges, answers with facts, no pressure tactics', max: 10 },
  { key: 'product', label: 'Product and market knowledge', hint: 'Accurate on listings, areas and process; no promises we cannot keep', max: 10 },
  { key: 'next_step', label: 'Clear next step', hint: 'Books a visit, a callback or sends listings with a time agreed', max: 10 },
  { key: 'compliance', label: 'Compliance and courtesy', hint: 'Respects DND and consent, polite close, no misleading claims', max: 10 },
];

export const QA_MAX = QA_CHECKLIST.reduce((a, c) => a + c.max, 0);

export interface QaScore {
  criterion: string;
  score: number;
  max: number;
  note?: string;
}

/** Clamps each score to its range and returns the total as a percentage (0 to 100). */
export function scoreTotal(scores: QaScore[]): number {
  const max = scores.reduce((a, s) => a + Math.max(0, s.max), 0);
  if (max === 0) return 0;
  const got = scores.reduce((a, s) => a + Math.min(Math.max(0, s.score), Math.max(0, s.max)), 0);
  return Math.round((got / max) * 100);
}

export function qaBand(total: number): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (total >= 80) return { label: 'Great', tone: 'success' };
  if (total >= 60) return { label: 'Needs coaching', tone: 'warning' };
  return { label: 'Review urgently', tone: 'danger' };
}
