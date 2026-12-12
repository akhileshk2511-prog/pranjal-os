// E-sign factory. Mock unless ESIGN_PROVIDER=leegality and the adapter is live (LIVE_MODE=true + key).
import { LeegalityEsign } from './leegality';
import { MockEsign } from './mock';
import type { EsignAdapter } from './types';

export type * from './types';
export { EsignNotConfiguredError } from './types';

let mock: MockEsign | null = null;

export function mockEsign(): MockEsign {
  mock ??= new MockEsign();
  return mock;
}

export function esignAdapter(): EsignAdapter {
  if (process.env.ESIGN_PROVIDER === 'leegality') {
    const l = new LeegalityEsign();
    if (l.live) return l;
  }
  return mockEsign();
}
