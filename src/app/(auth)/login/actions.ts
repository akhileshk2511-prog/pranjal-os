'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { authAdapter, type AuthFailure } from '@/integrations/auth';
import { requestMeta, setSessionCookie, signIn, signOut } from '@/lib/auth';
import { hit, peek } from '@/lib/security/rate-limit-store';

/** Failed password sign-ins allowed per email and per IP in 15 minutes before a short lockout. */
const FAIL_WINDOW_MS = 15 * 60_000;
const FAILS_PER_EMAIL = 8;
const FAILS_PER_IP = 40;

export interface LoginState {
  error?: string;
  /** Echoed back so the field keeps its value after React resets the form. */
  email?: string;
  info?: string;
  magicLink?: string;
  otpPhone?: string;
  devCode?: string;
}

const MESSAGES: Record<AuthFailure, string> = {
  invalid_credentials: 'That email and password do not match. Please try again.',
  inactive: 'This account is switched off. Please ask a director to turn it back on.',
  expired: 'That code or link has expired. Please request a new one.',
  not_found: 'We could not find an active account for that. Please check and try again.',
  too_many_attempts: 'Too many wrong codes. Please request a new code.',
};

function safeNext(raw: FormDataEntryValue | null): string {
  const v = typeof raw === 'string' ? raw : '';
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/app';
}

const emailSchema = z.email('Enter a valid email address');

export async function passwordSignIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = emailSchema.safeParse(form.get('email'));
  const password = String(form.get('password') ?? '');
  const typed = String(form.get('email') ?? '');
  if (!email.success) return { error: 'Enter a valid email address', email: typed };
  if (!password) return { error: 'Enter your password', email: typed };
  const ip = (await requestMeta()).ip ?? 'unknown';
  const keys = [`login-fail:e:${email.data.toLowerCase()}`, `login-fail:ip:${ip}`] as const;
  const [byEmail, byIp] = await Promise.all([peek(keys[0], FAILS_PER_EMAIL, FAIL_WINDOW_MS), peek(keys[1], FAILS_PER_IP, FAIL_WINDOW_MS)]);
  if (!byEmail.ok || !byIp.ok) {
    const mins = Math.max(1, Math.ceil(Math.max(byEmail.retryAfter, byIp.retryAfter) / 60));
    return { error: `Too many wrong passwords. Please wait ${mins} minute${mins === 1 ? '' : 's'} or use an email link.`, email: typed };
  }
  const res = await signIn(email.data, password);
  if (!res.ok) {
    if (res.reason === 'invalid_credentials') await Promise.all([hit(keys[0], 1_000_000, FAIL_WINDOW_MS), hit(keys[1], 1_000_000, FAIL_WINDOW_MS)]);
    return { error: MESSAGES[res.reason], email: typed };
  }
  redirect(safeNext(form.get('next')));
}

export async function requestMagicLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = emailSchema.safeParse(form.get('email'));
  if (!email.success) return { error: 'Enter a valid email address', email: String(form.get('email') ?? '') };
  const res = await authAdapter().createMagicLink(email.data);
  // Same message whether or not the account exists.
  const info = 'If that email has an account, a sign-in link is on its way. It works once, for 15 minutes.';
  if (!res.ok || process.env.NODE_ENV === 'production') return { info };
  const next = safeNext(form.get('next'));
  return { info, magicLink: `/auth/magic?token=${encodeURIComponent(res.value.token)}&next=${encodeURIComponent(next)}` };
}

export async function startOtp(_prev: LoginState, form: FormData): Promise<LoginState> {
  const phone = String(form.get('phone') ?? '').trim();
  if (!phone) return { error: 'Enter your mobile number' };
  const res = await authAdapter().startPhoneOtp(phone);
  if (!res.ok) return { error: MESSAGES[res.reason] };
  return { otpPhone: phone, info: 'We sent a 6-digit code to your phone.', ...(res.value.devCode ? { devCode: res.value.devCode } : {}) };
}

export async function verifyOtp(prev: LoginState, form: FormData): Promise<LoginState> {
  const phone = String(form.get('phone') ?? '');
  const code = String(form.get('code') ?? '');
  if (!/^\d{6}$/.test(code.trim())) return { ...prev, error: 'Enter the 6-digit code' };
  const res = await authAdapter().verifyPhoneOtp(phone, code, await requestMeta());
  if (!res.ok) return { ...prev, error: MESSAGES[res.reason] };
  await setSessionCookie(res.value);
  redirect(safeNext(form.get('next')));
}

/** Development only: one-click sign in as a seeded demo user. */
export async function demoSignIn(form: FormData): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Not available');
  const res = await authAdapter().devSignIn(String(form.get('email') ?? ''), await requestMeta());
  if (!res.ok) redirect('/login?error=demo');
  await setSessionCookie(res.value);
  redirect(safeNext(form.get('next')));
}

export async function signOutAction(): Promise<void> {
  await signOut();
  redirect('/login');
}
