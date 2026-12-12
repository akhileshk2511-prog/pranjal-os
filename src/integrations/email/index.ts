// Email factory. The dev mailbox by default; EMAIL_PROVIDER=resend|ses only when live (LIVE_MODE=true + keys).
import 'server-only';
import { MockEmail } from './mock';
import { ResendEmail } from './resend';
import { SesEmail } from './ses';
import type { EmailAdapter } from './types';

export type * from './types';
export { EmailNotConfiguredError } from './types';
export { listMailbox } from './mock';

let mock: MockEmail | null = null;

export function emailAdapter(): EmailAdapter {
  const want = process.env.EMAIL_PROVIDER ?? 'mock';
  const real = want === 'resend' ? new ResendEmail() : want === 'ses' ? new SesEmail() : null;
  if (real?.live) return real;
  mock ??= new MockEmail();
  return mock;
}

export function defaultFrom(orgName: string): { email: string; name: string } {
  return { email: process.env.EMAIL_FROM ?? 'hello@example.com', name: orgName };
}
