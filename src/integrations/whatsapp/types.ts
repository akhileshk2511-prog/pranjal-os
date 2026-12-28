// WhatsApp adapter contract (master prompt 6.5, architecture.md section 16).
// Providers: Meta Cloud API (direct), Gupshup, Interakt, AiSensy, Wati, Gallabox. The mock is the default;
// a real provider is used only when LIVE_MODE=true and its keys are set. Nothing reaches a real phone in development.

export type WhatsAppProviderKey = 'mock' | 'meta_cloud' | 'gupshup' | 'interakt' | 'aisensy' | 'wati' | 'gallabox';

export type WaDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';
export type WaMediaKind = 'image' | 'document' | 'video' | 'audio';

/** Click-to-WhatsApp ad referral, as Meta sends it on the first message from an ad. */
export interface WaReferral {
  source_type?: string;
  source_id?: string;
  source_url?: string;
  headline?: string;
  body?: string;
  ctwa_clid?: string;
}

export interface WaInboundEvent {
  type: 'message';
  provider: WhatsAppProviderKey;
  /** Known for the mock and for webhooks resolved to an org; otherwise resolved by our business number. */
  orgId?: string;
  /** Provider message id (wamid...). Used for idempotency. */
  externalId: string;
  /** Customer number, E.164 with +. Empty when WhatsApp hides it (the person uses a username); see userId. */
  from: string;
  /** WhatsApp's id for this person with our business, e.g. IN.1349120865530274. Meta sends it since April 2026. */
  userId?: string;
  /** Our phone number id, to ignore events for a number that is not ours. */
  phoneNumberId?: string;
  /** Our business number, E.164 with +, when the provider says. */
  to?: string;
  profileName?: string;
  at: string; // ISO
  kind: 'text' | WaMediaKind | 'interactive' | 'button' | 'location' | 'reaction' | 'unknown';
  text?: string;
  /** Provider id of the message the customer replied to. */
  replyTo?: string;
  /** For kind 'reaction': which message, and the emoji (null when they took it back). */
  reaction?: { messageId: string; emoji: string | null };
  media?: { mediaId?: string; url?: string; mime?: string; caption?: string; filename?: string };
  referral?: WaReferral;
  /** The raw message object, kept for the CTWA lead pipeline. */
  raw?: Record<string, unknown>;
}

export interface WaStatusEvent {
  type: 'status';
  provider: WhatsAppProviderKey;
  orgId?: string;
  providerMessageId: string;
  phoneNumberId?: string;
  status: WaDeliveryStatus;
  at: string;
  error?: string;
}

export type WaEvent = WaInboundEvent | WaStatusEvent;

/** Meta's verdict on a template, from the message_template_status_update webhook. */
export interface WaTemplateUpdate {
  templateId: string;
  status: string;
  reason?: string;
}

interface SendBase {
  orgId: string;
  /** Our internal messages.id; echoed by the mock, sent as biz_opaque_callback_data to Meta. */
  messageId: string;
  /** Customer number, E.164, or their WhatsApp user id when the number is hidden. */
  to: string;
  /** Provider id of the message this one quotes. */
  replyTo?: string;
}
export interface SendReactionRequest extends SendBase {
  /** Provider id of the message to react to. */
  target: string;
  /** Null takes our reaction back. */
  emoji: string | null;
}
export interface SendTextRequest extends SendBase {
  body: string;
  previewUrl?: boolean;
}
export interface SendTemplateRequest extends SendBase {
  templateName: string;
  language: string;
  /** Body variables in order ({{1}}, {{2}} ...). */
  variables: string[];
  headerMedia?: { kind: WaMediaKind; url: string };
  /** Rendered text, kept for our own records and the mock. */
  renderedBody?: string;
}
export interface SendMediaRequest extends SendBase {
  kind: WaMediaKind;
  url: string;
  /** File bytes. Real providers upload these, so the file never needs a public link. */
  file?: { data: Buffer; mime: string };
  caption?: string;
  filename?: string;
}
export interface SendInteractiveRequest extends SendBase {
  body: string;
  /** Up to 3 reply buttons, 20 characters each. */
  buttons?: { id: string; title: string }[];
  /** Or a menu of up to 10 choices behind one button. */
  list?: { button: string; rows: { id: string; title: string; description?: string }[] };
  footer?: string;
}

export interface SendResult {
  providerMessageId: string;
  status: 'queued' | 'sent';
}

export interface ParsedWaWebhook {
  events: WaEvent[];
  response?: { status: number; body: string; contentType: string };
}

export interface WhatsAppAdapter {
  readonly key: WhatsAppProviderKey;
  /** True when the adapter can message real numbers (LIVE_MODE + keys). The mock reports false. */
  readonly live: boolean;
  sendText(req: SendTextRequest): Promise<SendResult>;
  sendTemplate(req: SendTemplateRequest): Promise<SendResult>;
  sendMedia(req: SendMediaRequest): Promise<SendResult>;
  sendInteractive(req: SendInteractiveRequest): Promise<SendResult>;
  /** React to a customer's message with an emoji. */
  sendReaction(req: SendReactionRequest): Promise<SendResult>;
  /** Blue ticks for the customer's message. */
  markRead(orgId: string, providerMessageId: string, typing?: boolean): Promise<void>;
  /** Verify the provider signature and parse a webhook into normalised events. */
  parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWaWebhook>;
}

export class WhatsAppNotConfiguredError extends Error {
  constructor(provider: WhatsAppProviderKey, missing: string[]) {
    super(`WhatsApp provider ${provider} is not configured (needs ${missing.join(', ')})`);
    this.name = 'WhatsAppNotConfiguredError';
  }
}
