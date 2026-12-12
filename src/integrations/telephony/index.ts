// Telephony factory. Mock by default; TELEPHONY_PROVIDER picks a real adapter (still inert unless LIVE_MODE=true + keys).
import { MockTelephony } from './mock';
import { PROVIDERS, StubTelephony } from './providers/stub';
import type { TelephonyAdapter, TelephonyProviderKey } from './types';

export type * from './types';
export { TelephonyNotConfiguredError } from './types';
export { mockOutcome, planOutbound, simulateInbound, simulateMissed } from './mock';
export { PROVIDERS } from './providers/stub';
export { toneWav } from './wav';

const cache = new Map<TelephonyProviderKey, TelephonyAdapter>();

export function isProviderKey(v: string): v is TelephonyProviderKey {
  return v === 'mock' || v in PROVIDERS;
}

/** The configured outbound provider, or a specific one (for webhooks and recordings). */
export function telephony(key?: TelephonyProviderKey): TelephonyAdapter {
  const k: TelephonyProviderKey = key ?? (() => {
    const env = process.env.TELEPHONY_PROVIDER ?? 'mock';
    return isProviderKey(env) ? env : 'mock';
  })();
  let a = cache.get(k);
  if (!a) {
    a = k === 'mock' ? new MockTelephony() : new StubTelephony(PROVIDERS[k]);
    cache.set(k, a);
  }
  return a;
}

/** Provider used to place calls right now: the configured one when live, otherwise the mock. */
export function activeTelephony(): TelephonyAdapter {
  const a = telephony();
  return a.live || a.key === 'mock' ? a : telephony('mock');
}
