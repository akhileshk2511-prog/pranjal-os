'use server';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { userCredentials, users } from '@/db/schema';
import { ActionError } from '@/lib/action';
import { hashPassword, verifyPassword } from '@/lib/auth/crypto';
import { LOCALE_COOKIE } from '@/i18n/config';
import { selfAction } from './self-action';
import { availabilityInput, changePasswordInput, profileInput } from './users-schema';

export const setMyAvailability = selfAction(availabilityInput, async ({ tx, session, input }) => {
  const [before] = await tx.select({ availability: users.availability }).from(users).where(eq(users.id, session.userId)).limit(1);
  await tx.update(users).set({ availability: input.availability, updatedBy: session.userId }).where(eq(users.id, session.userId));
  return {
    data: { availability: input.availability },
    summary: `Set availability to ${input.availability.replace('_', ' ')}`,
    changes: { availability: { from: before?.availability ?? null, to: input.availability } },
  };
});

export const updateMyProfile = selfAction(profileInput, async ({ tx, session, input }) => {
  const [before] = await tx.select({ fullName: users.fullName, phone: users.phone, locale: users.locale }).from(users).where(eq(users.id, session.userId)).limit(1);
  const next = { fullName: input.fullName, phone: input.phone ?? null, locale: input.locale };
  await tx.update(users).set({ ...next, updatedBy: session.userId }).where(eq(users.id, session.userId));
  (await cookies()).set(LOCALE_COOKIE, input.locale, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of ['fullName', 'phone', 'locale'] as const) if (before?.[k] !== next[k]) changes[k] = { from: before?.[k] ?? null, to: next[k] };
  return { data: next, summary: 'Updated own profile', changes };
});

export const changeMyPassword = selfAction(changePasswordInput, async ({ tx, session, input }) => {
  const [cred] = await tx.select({ hash: userCredentials.passwordHash }).from(userCredentials).where(eq(userCredentials.userId, session.userId)).limit(1);
  if (!cred || !(await verifyPassword(input.current, cred.hash))) {
    throw new ActionError('Current password is not right', { current: ['Current password is not right'] });
  }
  await tx.update(userCredentials).set({ passwordHash: await hashPassword(input.next), updatedBy: session.userId }).where(eq(userCredentials.userId, session.userId));
  return { data: { ok: true }, summary: 'Changed own password' };
});
