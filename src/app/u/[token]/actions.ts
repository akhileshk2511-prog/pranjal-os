'use server';
import { unsubscribeByToken } from '@/modules/outbound/unsubscribe';

export async function confirmUnsubscribe(token: string): Promise<{ ok: boolean }> {
  if (typeof token !== 'string' || token.length > 200) return { ok: false };
  const r = await unsubscribeByToken(token);
  return { ok: r.ok };
}
