// Real WhatsApp providers. Each refuses to send until LIVE_MODE=true and its keys are set. Meta Cloud API is
// implemented (it is the reference every BSP wraps); the BSPs are documented stubs that parse Meta-shaped
// webhooks and throw on send until Pranjal picks a vendor (docs/adapters/whatsapp.md lists endpoints per BSP).
import { GRAPH_VERSION, interactivePayload, mediaPayload, parseCloudWebhook, readPayload, templatePayload, textPayload, verifyHubSignature } from '../cloud';
import {
  WhatsAppNotConfiguredError,
  type ParsedWaWebhook,
  type SendInteractiveRequest,
  type SendMediaRequest,
  type SendResult,
  type SendTemplateRequest,
  type SendTextRequest,
  type WhatsAppAdapter,
  type WhatsAppProviderKey,
} from '../types';

export interface WaProviderDescriptor {
  key: Exclude<WhatsAppProviderKey, 'mock'>;
  label: string;
  envKeys: string[];
  /** Where outbound messages go (for the docs and the error message). */
  sendEndpoint: string;
  signatureHeader?: string;
  secretEnv?: string;
}

export const WA_PROVIDERS: Record<Exclude<WhatsAppProviderKey, 'mock'>, WaProviderDescriptor> = {
  meta_cloud: {
    key: 'meta_cloud',
    label: 'Meta WhatsApp Cloud API',
    envKeys: ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'META_APP_SECRET'],
    sendEndpoint: `https://graph.facebook.com/${GRAPH_VERSION}/{phone_number_id}/messages`,
    signatureHeader: 'x-hub-signature-256',
    secretEnv: 'META_APP_SECRET',
  },
  gupshup: { key: 'gupshup', label: 'Gupshup', envKeys: ['GUPSHUP_API_KEY', 'GUPSHUP_APP_NAME', 'GUPSHUP_SOURCE_NUMBER'], sendEndpoint: 'https://api.gupshup.io/wa/api/v1/msg' },
  interakt: { key: 'interakt', label: 'Interakt', envKeys: ['INTERAKT_API_KEY'], sendEndpoint: 'https://api.interakt.ai/v1/public/message/', signatureHeader: 'interakt-signature', secretEnv: 'INTERAKT_WEBHOOK_SECRET' },
  aisensy: { key: 'aisensy', label: 'AiSensy', envKeys: ['AISENSY_API_KEY'], sendEndpoint: 'https://backend.aisensy.com/campaign/t1/api/v2' },
  wati: { key: 'wati', label: 'Wati', envKeys: ['WATI_API_ENDPOINT', 'WATI_ACCESS_TOKEN'], sendEndpoint: '{WATI_API_ENDPOINT}/api/v1/sendSessionMessage/{whatsappNumber}' },
  gallabox: { key: 'gallabox', label: 'Gallabox', envKeys: ['GALLABOX_API_KEY', 'GALLABOX_API_SECRET', 'GALLABOX_CHANNEL_ID'], sendEndpoint: 'https://server.gallabox.com/devapi/messages/whatsapp' },
};

export class StubWhatsApp implements WhatsAppAdapter {
  readonly key: Exclude<WhatsAppProviderKey, 'mock'>;
  readonly live: boolean;

  constructor(protected readonly d: WaProviderDescriptor) {
    this.key = d.key;
    this.live = process.env.LIVE_MODE === 'true' && d.envKeys.every((k) => !!process.env[k]);
  }

  protected guard(): void {
    const missing = this.d.envKeys.filter((k) => !process.env[k]);
    if (process.env.LIVE_MODE !== 'true') missing.unshift('LIVE_MODE=true');
    if (missing.length) throw new WhatsAppNotConfiguredError(this.key, missing);
  }

  protected async post(payload: Record<string, unknown>): Promise<SendResult> {
    this.guard();
    void payload; // built and validated, but this BSP's HTTP call is not wired yet
    throw new Error(`${this.d.label}: sending is not implemented yet (${this.d.sendEndpoint}). See docs/adapters/whatsapp.md`);
  }

  sendText(r: SendTextRequest) {
    return this.post(textPayload(r.to, r.body, r.previewUrl));
  }
  sendTemplate(r: SendTemplateRequest) {
    return this.post(templatePayload(r.to, r.templateName, r.language, r.variables, r.headerMedia));
  }
  sendMedia(r: SendMediaRequest) {
    return this.post(mediaPayload(r.to, r.kind, r.url, r.caption, r.filename));
  }
  sendInteractive(r: SendInteractiveRequest) {
    return this.post(interactivePayload(r.to, r.body, r.buttons, r.footer));
  }
  async markRead(_orgId: string, providerMessageId: string): Promise<void> {
    if (!this.live) return;
    await this.post(readPayload(providerMessageId)).catch(() => undefined);
  }
  async parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWaWebhook> {
    const secret = this.d.secretEnv ? process.env[this.d.secretEnv] : undefined;
    if (secret && this.d.signatureHeader && !verifyHubSignature(secret, req.body, req.headers.get(this.d.signatureHeader))) {
      return { events: [], response: { status: 401, body: '{"error":"Invalid signature"}', contentType: 'application/json' } };
    }
    let body: unknown = null;
    try {
      body = JSON.parse(req.body);
    } catch {
      return { events: [] };
    }
    // BSPs that wrap Meta's body put it under `payload` or `data`.
    const b = body as { entry?: unknown; payload?: unknown; data?: unknown };
    return { events: parseCloudWebhook(b.entry ? b : (b.payload ?? b.data ?? b), this.key) };
  }
}

/** Meta Cloud API: the one real implementation. Still inert unless LIVE_MODE=true and the keys are set. */
export class MetaCloudWhatsApp extends StubWhatsApp {
  constructor() {
    super(WA_PROVIDERS.meta_cloud);
  }
  protected override async post(payload: Record<string, unknown>): Promise<SendResult> {
    this.guard();
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    const j = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!res.ok || !j.messages?.[0]) throw new Error(`WhatsApp Cloud API ${res.status}: ${j.error?.message ?? 'send failed'}`);
    return { providerMessageId: j.messages[0].id, status: 'sent' };
  }
}
