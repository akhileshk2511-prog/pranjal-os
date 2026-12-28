// WhatsApp factory. Mock by default; WHATSAPP_PROVIDER picks a real adapter (still inert unless LIVE_MODE=true + keys).
import { MockWhatsApp } from './mock';
import { MetaCloudWhatsApp, StubWhatsApp, WA_PROVIDERS } from './providers/stub';
import type { WhatsAppAdapter, WhatsAppProviderKey } from './types';

export type * from './types';
export { WhatsAppNotConfiguredError } from './types';
export { mockReplyText, mockWaOutcome, planMockSend, simulateInboundWhatsApp } from './mock';
export { MetaCloudWhatsApp, WA_PROVIDERS } from './providers/stub';
export { cloudInboundFixture, isWaUserId, parseCloudWebhook, parseTemplateUpdates, signHub, verifyHubSignature } from './cloud';
export * from './window';

const cache = new Map<WhatsAppProviderKey, WhatsAppAdapter>();

export function isWaProviderKey(v: string): v is WhatsAppProviderKey {
  return v === 'mock' || v in WA_PROVIDERS;
}

export function whatsapp(key?: WhatsAppProviderKey): WhatsAppAdapter {
  const env = process.env.WHATSAPP_PROVIDER ?? 'mock';
  const k: WhatsAppProviderKey = key ?? (isWaProviderKey(env) ? env : 'mock');
  let a = cache.get(k);
  if (!a) {
    a = k === 'mock' ? new MockWhatsApp() : k === 'meta_cloud' ? new MetaCloudWhatsApp() : new StubWhatsApp(WA_PROVIDERS[k]);
    cache.set(k, a);
  }
  return a;
}

/** The adapter to send with right now: the configured provider when live, otherwise the mock. */
export function activeWhatsApp(): WhatsAppAdapter {
  const a = whatsapp();
  return a.live || a.key === 'mock' ? a : whatsapp('mock');
}
