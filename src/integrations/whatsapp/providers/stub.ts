// Real WhatsApp providers. Each refuses to send until LIVE_MODE=true and its keys are set. Meta Cloud API is
// implemented (it is the reference every BSP wraps); the BSPs are documented stubs that parse Meta-shaped
// webhooks and throw on send until Pranjal picks a vendor (docs/adapters/whatsapp.md lists endpoints per BSP).
import { explainMetaError, graph, MetaGraphError } from '@/integrations/meta/graph';
import { interactivePayload, listPayload, mediaPayload, parseCloudWebhook, reactionPayload, readPayload, templatePayload, textPayload, verifyHubSignature, withReply } from '../cloud';
import {
  WhatsAppNotConfiguredError,
  type ParsedWaWebhook,
  type SendInteractiveRequest,
  type SendMediaRequest,
  type SendReactionRequest,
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
    sendEndpoint: 'https://graph.facebook.com/{version}/{phone_number_id}/messages',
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

  constructor(protected readonly d: WaProviderDescriptor) {
    this.key = d.key;
  }

  get live(): boolean {
    return process.env.LIVE_MODE === 'true' && this.d.envKeys.every((k) => !!process.env[k]);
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
    return this.post(withReply(textPayload(r.to, r.body, r.previewUrl), r.replyTo));
  }
  sendTemplate(r: SendTemplateRequest) {
    return this.post(templatePayload(r.to, r.templateName, r.language, r.variables, r.headerMedia));
  }
  sendMedia(r: SendMediaRequest) {
    return this.post(withReply(mediaPayload(r.to, r.kind, r.url, r.caption, r.filename), r.replyTo));
  }
  sendInteractive(r: SendInteractiveRequest) {
    return this.post(withReply(r.list ? listPayload(r.to, r.body, r.list, r.footer) : interactivePayload(r.to, r.body, r.buttons ?? [], r.footer), r.replyTo));
  }
  sendReaction(r: SendReactionRequest) {
    return this.post(reactionPayload(r.to, r.target, r.emoji));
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

export interface MetaCloudCredentials {
  token: string;
  phoneNumberId: string;
}

/**
 * Meta Cloud API: the one real implementation. Uses the credentials saved in Settings, WhatsApp (see
 * modules/whatsapp/connection.ts) or, without them, the WHATSAPP_* env keys. Inert unless LIVE_MODE=true.
 */
export class MetaCloudWhatsApp extends StubWhatsApp {
  constructor(private readonly creds?: MetaCloudCredentials) {
    super(WA_PROVIDERS.meta_cloud);
  }
  override get live(): boolean {
    return process.env.LIVE_MODE === 'true' && (!!this.creds || this.d.envKeys.every((k) => !!process.env[k]));
  }
  protected override guard(): void {
    if (this.creds && process.env.LIVE_MODE === 'true') return;
    super.guard();
  }
  private get auth(): MetaCloudCredentials {
    return this.creds ?? { token: process.env.WHATSAPP_TOKEN!, phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID! };
  }

  protected override async post(payload: Record<string, unknown>): Promise<SendResult> {
    this.guard();
    const { token, phoneNumberId } = this.auth;
    let j: { messages?: { id: string }[] };
    try {
      j = await graph(`${phoneNumberId}/messages`, { token, method: 'POST', body: payload });
    } catch (e) {
      throw e instanceof MetaGraphError ? new Error(explainMetaError(e)) : e;
    }
    if (!j.messages?.[0]) throw new Error('Meta did not confirm the message. Try again.');
    return { providerMessageId: j.messages[0].id, status: 'sent' };
  }

  /** Files are uploaded to Meta and sent by id, so private attachments never need a public link. */
  override async sendMedia(r: SendMediaRequest): Promise<SendResult> {
    this.guard();
    if (!r.file) return super.sendMedia(r);
    const { token, phoneNumberId } = this.auth;
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', r.file.mime);
    form.set('file', new Blob([new Uint8Array(r.file.data)], { type: r.file.mime }), r.filename ?? 'file');
    let id: string;
    try {
      id = (await graph<{ id: string }>(`${phoneNumberId}/media`, { token, method: 'POST', form, timeoutMs: 60_000 })).id;
    } catch (e) {
      throw e instanceof MetaGraphError ? new Error(explainMetaError(e)) : e;
    }
    return this.post(withReply(mediaPayload(r.to, r.kind, { id }, r.caption, r.filename), r.replyTo));
  }

  /** Also shows "typing..." to the customer when asked, which clears after 25 s or on our reply. */
  override async markRead(_orgId: string, providerMessageId: string, typing = false): Promise<void> {
    if (!this.live) return;
    const { token, phoneNumberId } = this.auth;
    await graph(`${phoneNumberId}/messages`, { token, method: 'POST', body: { ...readPayload(providerMessageId), ...(typing ? { typing_indicator: { type: 'text' } } : {}) } }).catch(() => undefined);
  }
}
