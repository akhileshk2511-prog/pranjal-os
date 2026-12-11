// Duplicate detection for contacts: phone (normalised to the last 10 digits), exact email, and name similarity.
// Pure scoring helpers are exported for unit tests; findDuplicates runs the indexed lookup (pg_trgm on phone and name).
import { and, isNull, sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import { contacts } from '@/db/schema';
import { phoneDigits } from './schema';

export interface DuplicateProbe {
  phone?: string | null;
  email?: string | null;
  name?: string | null;
  /** Ignore this contact (e.g. the record being edited). */
  excludeContactId?: string | null;
}

export type MatchKind = 'phone' | 'phone_partial' | 'email' | 'name';

export interface DuplicateCandidate {
  contactId: string;
  fullName: string;
  primaryPhone: string | null;
  primaryEmail: string | null;
  roles: string[];
  matchedOn: MatchKind[];
  /** 0 to 100. Exact phone or email is 100; a name-only match tops out near 60. */
  score: number;
}

/** Normalised phone key: 10 digits for an Indian mobile, else null. */
export function normalisePhoneKey(input: string | null | undefined): string | null {
  if (!input) return null;
  const d = phoneDigits(input);
  return /^\d{10}$/.test(d) ? d : null;
}

/** Lower-cased, de-spaced name used for comparisons. */
export function normaliseName(input: string | null | undefined): string {
  return (input ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\b(mr|mrs|ms|dr|shri|smt)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  // Same padding scheme as pg_trgm: each word padded with two leading spaces and one trailing space.
  const out = new Set<string>();
  for (const w of s.split(' ').filter(Boolean)) {
    const p = `  ${w} `;
    for (let i = 0; i + 3 <= p.length; i++) out.add(p.slice(i, i + 3));
  }
  return out;
}

/** Trigram similarity in [0, 1], matching pg_trgm's similarity() closely enough for tests and client hints. */
export function nameSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  const A = trigrams(normaliseName(a));
  const B = trigrams(normaliseName(b));
  if (A.size === 0 || B.size === 0) return 0;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  return shared / (A.size + B.size - shared);
}

export const NAME_THRESHOLD = 0.45;

/** Score one candidate against a probe. Returns null when nothing matches. */
export function scoreCandidate(
  probe: DuplicateProbe,
  c: { fullName: string; phoneNormalized: string | null; primaryEmail: string | null; altEmails?: string[] | null },
): { matchedOn: MatchKind[]; score: number } | null {
  const matchedOn: MatchKind[] = [];
  let score = 0;
  const key = normalisePhoneKey(probe.phone);
  const partial = probe.phone ? phoneDigits(probe.phone) : '';
  if (key && c.phoneNormalized === key) {
    matchedOn.push('phone');
    score = 100;
  } else if (!key && partial.length >= 6 && c.phoneNormalized?.startsWith(partial)) {
    matchedOn.push('phone_partial');
    score = Math.max(score, 40 + partial.length * 4);
  }
  const email = probe.email?.trim().toLowerCase();
  if (email && (c.primaryEmail?.toLowerCase() === email || (c.altEmails ?? []).some((e) => e.toLowerCase() === email))) {
    matchedOn.push('email');
    score = 100;
  }
  if (probe.name && normaliseName(probe.name).length >= 3) {
    const sim = nameSimilarity(probe.name, c.fullName);
    if (sim >= NAME_THRESHOLD) {
      matchedOn.push('name');
      // Name adds confidence to a phone or email hit; alone it is only a hint.
      score = score >= 100 ? 100 : Math.max(score, Math.round(sim * 60)) + (score > 0 ? 15 : 0);
    }
  }
  if (!matchedOn.length) return null;
  return { matchedOn, score: Math.min(100, score) };
}

/** Find possible duplicates of a contact. Uses indexed lookups only; returns at most `limit`, best first. */
export async function findDuplicates(tx: Tx, probe: DuplicateProbe, limit = 5): Promise<DuplicateCandidate[]> {
  const key = normalisePhoneKey(probe.phone);
  const partial = probe.phone ? phoneDigits(probe.phone) : '';
  const email = probe.email?.trim().toLowerCase() || null;
  const name = probe.name && normaliseName(probe.name).length >= 3 ? probe.name.trim() : null;

  const conds = [];
  if (key) conds.push(sql`${contacts.phoneNormalized} = ${key}`);
  else if (partial.length >= 6) conds.push(sql`${contacts.phoneNormalized} like ${partial + '%'}`);
  if (email) conds.push(sql`lower(${contacts.primaryEmail}) = ${email}`, sql`${email} = any(${contacts.altEmails})`);
  if (name) conds.push(sql`${contacts.fullName} % ${name}`);
  if (!conds.length) return [];

  const rows = await tx
    .select({
      id: contacts.id,
      fullName: contacts.fullName,
      primaryPhone: contacts.primaryPhone,
      phoneNormalized: contacts.phoneNormalized,
      primaryEmail: contacts.primaryEmail,
      altEmails: contacts.altEmails,
      roles: contacts.roles,
    })
    .from(contacts)
    .where(
      and(
        isNull(contacts.deletedAt),
        probe.excludeContactId ? sql`${contacts.id} <> ${probe.excludeContactId}` : undefined,
        sql`(${sql.join(conds, sql` or `)})`,
      ),
    )
    .limit(25);

  const scored: DuplicateCandidate[] = [];
  for (const r of rows) {
    const s = scoreCandidate(probe, r);
    if (!s) continue;
    scored.push({
      contactId: r.id,
      fullName: r.fullName,
      primaryPhone: r.primaryPhone,
      primaryEmail: r.primaryEmail,
      roles: (r.roles ?? []) as string[],
      matchedOn: s.matchedOn,
      score: s.score,
    });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
