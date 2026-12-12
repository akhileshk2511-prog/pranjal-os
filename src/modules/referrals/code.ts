// Referral codes: first name plus 4 unambiguous characters, e.g. PRIYA-K7QM.
import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function referralCode(name: string, rand: (n: number) => number = randomInt): string {
  const stem = (name.trim().split(/\s+/)[0] ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'FRIEND';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += ALPHABET[rand(ALPHABET.length)];
  return `${stem}-${tail}`;
}

export const isReferralCode = (v: string): boolean => /^[A-Z]{1,8}-[A-Z2-9]{4}$/.test(v);

/** Reward state shown in the list: stored status wins; a closed referred lead makes it eligible. */
export function rewardState(stored: string, referredClosed: boolean): 'none' | 'eligible' | 'paid' {
  if (stored === 'paid') return 'paid';
  if (stored === 'eligible' || referredClosed) return 'eligible';
  return 'none';
}

export function referralLink(code: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return `${base}/r/${code}`;
}
