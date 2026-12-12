// Telephony adapter contract (master prompt 6.4, architecture.md section 16).
// Every provider (Acefone, Exotel, MyOperator, Tata Smartflo, Knowlarity, MCUBE, Twilio, generic SIP) implements this.
// The mock is the default; a real provider is used only when LIVE_MODE=true and its keys are set.

export type TelephonyProviderKey =
  | 'mock'
  | 'acefone'
  | 'exotel'
  | 'myoperator'
  | 'tata_smartflo'
  | 'knowlarity'
  | 'mcube'
  | 'twilio'
  | 'sip';

export type CallDirection = 'inbound' | 'outbound';

/** Normalised call lifecycle events. Provider webhooks are parsed into these. */
export type TelephonyEventType =
  | 'call.ringing'
  | 'call.answered'
  | 'call.ended'
  | 'call.missed'
  | 'recording.ready';

export type EndReason = 'completed' | 'no_answer' | 'busy' | 'failed' | 'cancelled';

export interface TelephonyEvent {
  type: TelephonyEventType;
  provider: TelephonyProviderKey;
  providerCallId: string;
  /** Present when the provider (or mock) knows it; webhooks from real providers resolve the org by number. */
  orgId?: string;
  direction: CallDirection;
  /** E.164 numbers. For outbound: from = caller ID, to = customer. For inbound: from = customer, to = our number. */
  from: string;
  to: string;
  at: string; // ISO time of the event
  endReason?: EndReason;
  durationSeconds?: number; // total, ring + talk
  talkSeconds?: number;
  recordingUrl?: string; // provider URL; fetched and stored by us
  recordingDurationSeconds?: number;
  raw?: Record<string, unknown>;
}

export interface ClickToCallRequest {
  orgId: string;
  /** Our internal call id; mock and most providers echo it back as custom data. */
  callId: string;
  /** Agent leg: the agent's phone (E.164) or a WebRTC/SIP endpoint id. */
  agentNumber: string;
  /** Customer number (E.164). Never sent to the browser. */
  customerNumber: string;
  /** Caller ID shown to the customer (tracking number or 140-series for promotional lists). */
  callerId?: string | null;
  record?: boolean;
  /** Mark as Insta call (auto bridge on new lead). */
  insta?: boolean;
}

export interface ClickToCallResult {
  providerCallId: string;
  status: 'queued' | 'ringing';
}

export interface AllocatedNumber {
  number: string; // E.164
  provider: TelephonyProviderKey;
  providerRef?: string;
}

export interface ParsedWebhook {
  events: TelephonyEvent[];
  /** Body to return to the provider (some expect XML or a specific JSON). */
  response?: { status: number; body: string; contentType: string };
}

export interface TelephonyAdapter {
  readonly key: TelephonyProviderKey;
  /** True when the adapter can place real calls (LIVE_MODE + keys). Mock reports false. */
  readonly live: boolean;
  /** Click to call: rings the agent first, then bridges the customer. */
  clickToCall(req: ClickToCallRequest): Promise<ClickToCallResult>;
  /** Insta call: bridge the assigned agent and a brand new lead. Same contract as clickToCall with insta=true. */
  bridge(req: ClickToCallRequest): Promise<ClickToCallResult>;
  hangup(providerCallId: string): Promise<void>;
  /** Virtual tracking numbers for campaigns (M5). */
  allocateNumber(opts: { orgId: string; label?: string; prefix?: string }): Promise<AllocatedNumber>;
  releaseNumber(number: string): Promise<void>;
  /** Verify signature and parse a webhook request into normalised events. */
  parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWebhook>;
  /** Download a recording so we can store it in our own bucket. */
  fetchRecording(url: string): Promise<{ body: Buffer; contentType: string }>;
}

export class TelephonyNotConfiguredError extends Error {
  constructor(provider: TelephonyProviderKey, missing: string[]) {
    super(`Telephony provider ${provider} is not configured (needs LIVE_MODE=true and ${missing.join(', ')})`);
    this.name = 'TelephonyNotConfiguredError';
  }
}
