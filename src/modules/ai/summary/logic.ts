// Lead summary and next best action: facts in, prompt and offline answer out. Pure, so it is unit tested directly.
import { z } from 'zod';
import { formatBhk, formatINRCompact, formatRelative } from '@/lib/format';

export const SUMMARY_PROMPT_VERSION = 'lead-summary.v1';

export const NEXT_KINDS = ['call', 'whatsapp', 'share_listings', 'book_visit', 'confirm_visit', 'visit_feedback', 'nurture'] as const;
export type NextKind = (typeof NEXT_KINDS)[number];

export const summarySchema = z.object({
  summary: z.string().min(10).max(700),
  facts: z.array(z.string().max(160)).max(6),
  nextAction: z.object({
    kind: z.enum(NEXT_KINDS),
    title: z.string().min(3).max(120),
    why: z.string().max(240),
    dueInHours: z.number().int().min(0).max(24 * 14),
  }),
});
export type LeadSummaryOutput = z.infer<typeof summarySchema>;

export interface LeadFacts {
  code: string;
  firstName: string | null;
  intent: 'buy' | 'rent' | 'lease' | 'invest' | 'sell' | 'let_out';
  bhkMin: number | null;
  bhkMax: number | null;
  budgetMaxPaise: number | null;
  rentMaxPaise: number | null;
  areas: string[];
  stage: string;
  stageCategory: string;
  temperature: 'hot' | 'warm' | 'cold';
  source: string | null;
  createdAt: Date;
  lastActivityAt: Date | null;
  recent: { type: string; title: string; at: Date }[];
  callsConnected: number;
  visitsDone: number;
  upcomingVisitAt: Date | null;
  openTasks: number;
  goodMatches: number;
  dnd: boolean;
}

const INTENT_VERB: Record<LeadFacts['intent'], string> = {
  buy: 'buy',
  rent: 'rent',
  lease: 'lease',
  invest: 'invest in',
  sell: 'sell',
  let_out: 'let out',
};

function wantPhrase(f: LeadFacts): string {
  const bhk = f.bhkMin ? (f.bhkMax && f.bhkMax !== f.bhkMin ? `${formatBhk(f.bhkMin)} to ${formatBhk(f.bhkMax)}` : formatBhk(f.bhkMin)) : 'a home';
  const where = f.areas.length ? ` in ${f.areas.slice(0, 3).join(', ')}` : '';
  const money =
    f.intent === 'rent' || f.intent === 'lease'
      ? f.rentMaxPaise
        ? `, rent up to ${formatINRCompact(f.rentMaxPaise)} a month`
        : ''
      : f.budgetMaxPaise
        ? `, budget up to ${formatINRCompact(f.budgetMaxPaise)}`
        : '';
  return `wants to ${INTENT_VERB[f.intent]} ${bhk}${where}${money}`;
}

/** The text sent to the model. Facts only, no phone numbers or emails. */
export function buildSummaryPrompt(f: LeadFacts, now: Date): string {
  const lines = [
    `Lead ${f.code}. ${f.firstName ?? 'The client'} ${wantPhrase(f)}.`,
    `Stage: ${f.stage} (${f.stageCategory}). Temperature: ${f.temperature}. Source: ${f.source ?? 'unknown'}. Created ${formatRelative(f.createdAt, now)}.`,
    `Connected calls: ${f.callsConnected}. Visits done: ${f.visitsDone}. Upcoming visit: ${f.upcomingVisitAt ? formatRelative(f.upcomingVisitAt, now) : 'none'}. Open tasks: ${f.openTasks}. Strong listing matches: ${f.goodMatches}. Do not disturb: ${f.dnd ? 'yes' : 'no'}.`,
    'Recent activity, newest first:',
    ...(f.recent.length ? f.recent.slice(0, 10).map((r) => `- ${formatRelative(r.at, now)}: [${r.type}] ${r.title}`) : ['- none']),
  ];
  return lines.join('\n');
}

export const SUMMARY_SYSTEM =
  'You help property agents in Mumbai. Write a short, factual lead summary (two or three sentences, plain English, no em dashes) ' +
  'and pick one next best action from the allowed kinds. Use only the facts given; never invent prices, names or promises. ' +
  'Use Indian number formats (lakh, crore). If the client is on Do Not Disturb, never suggest a promotional call.';

function daysBetween(a: Date, b: Date): number {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}

/** Deterministic offline answer that follows the same rules a good agent would. */
export function mockSummary(f: LeadFacts, now: Date): LeadSummaryOutput {
  const name = f.firstName ?? 'The client';
  const last = f.recent[0];
  const quietDays = f.lastActivityAt ? daysBetween(f.lastActivityAt, now) : daysBetween(f.createdAt, now);
  const summary = [
    `${name} ${wantPhrase(f)}.`,
    `Came in via ${f.source ?? 'an unknown source'} ${formatRelative(f.createdAt, now).toLowerCase()} and is ${f.temperature} at the ${f.stage} stage.`,
    last ? `Last touch: ${last.title.replace(/\.$/, '')} (${formatRelative(last.at, now).toLowerCase()}).` : 'No one has been in touch yet.',
  ].join(' ');

  const facts: string[] = [];
  facts.push(`${f.callsConnected} connected call${f.callsConnected === 1 ? '' : 's'}, ${f.visitsDone} visit${f.visitsDone === 1 ? '' : 's'} done`);
  if (f.goodMatches) facts.push(`${f.goodMatches} strong listing match${f.goodMatches === 1 ? '' : 'es'}`);
  if (f.openTasks) facts.push(`${f.openTasks} open task${f.openTasks === 1 ? '' : 's'}`);
  if (quietDays >= 7) facts.push(`Quiet for ${quietDays} days`);
  if (f.dnd) facts.push('On Do Not Disturb');

  let next: LeadSummaryOutput['nextAction'];
  if (f.stageCategory === 'won' || f.stageCategory === 'lost') {
    next = { kind: 'nurture', title: 'Check in about referrals in a month', why: 'The lead is closed, so keep the relationship warm.', dueInHours: 24 * 14 };
  } else if (f.callsConnected === 0 && f.recent.every((r) => r.type !== 'call' && r.type !== 'whatsapp')) {
    next = f.dnd
      ? { kind: 'whatsapp', title: `Send ${name} a WhatsApp introduction`, why: 'No contact yet and the number is on DND, so use WhatsApp with consent.', dueInHours: 1 }
      : { kind: 'call', title: `Call ${name} now`, why: 'No one has spoken to this lead yet. Leads called in the first hour convert best.', dueInHours: 1 };
  } else if (f.upcomingVisitAt) {
    next = { kind: 'confirm_visit', title: 'Confirm the upcoming visit on WhatsApp', why: 'A visit is booked. A reminder the day before cuts no-shows.', dueInHours: Math.max(1, Math.round((f.upcomingVisitAt.getTime() - now.getTime()) / 3_600_000) - 24) };
  } else if (f.visitsDone > 0 && f.recent[0]?.type === 'visit') {
    next = { kind: 'visit_feedback', title: 'Call for feedback on the visit', why: 'The last thing that happened was a visit. Feedback within a day keeps momentum.', dueInHours: 4 };
  } else if (f.goodMatches > 0 && f.visitsDone === 0) {
    next = { kind: 'share_listings', title: `Share the ${Math.min(f.goodMatches, 3)} best matches on WhatsApp`, why: 'There are strong matches and no visit yet.', dueInHours: 2 };
  } else if (quietDays >= 7) {
    next = { kind: 'whatsapp', title: `Re-engage ${name} with a short WhatsApp`, why: `No activity for ${quietDays} days.`, dueInHours: 24 };
  } else if (f.visitsDone === 0) {
    next = { kind: 'book_visit', title: 'Offer two visit slots this weekend', why: 'The client is engaged but has not seen a property yet.', dueInHours: 24 };
  } else {
    next = { kind: 'call', title: `Follow up with ${name}`, why: 'Keep the conversation moving toward an offer.', dueInHours: 24 };
  }
  return { summary, facts, nextAction: next };
}

/** Task type and priority for an accepted next action. */
export function taskForAction(kind: NextKind): { type: 'callback' | 'follow_up' | 'site_visit'; priority: 'normal' | 'high' } {
  if (kind === 'call') return { type: 'callback', priority: 'high' };
  if (kind === 'book_visit' || kind === 'confirm_visit') return { type: 'site_visit', priority: 'normal' };
  return { type: 'follow_up', priority: 'normal' };
}
