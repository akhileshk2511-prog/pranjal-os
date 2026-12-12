// Real provider adapters. Each is a documented stub: it refuses to dial until LIVE_MODE=true and its keys are set,
// and parses that provider's webhook fields into normalised events. Finish the HTTP calls when Pranjal picks a vendor
// (docs/adapters/telephony.md lists endpoints and fields per provider).
import {
  TelephonyNotConfiguredError,
  type AllocatedNumber,
  type ClickToCallRequest,
  type ClickToCallResult,
  type EndReason,
  type ParsedWebhook,
  type TelephonyAdapter,
  type TelephonyEvent,
  type TelephonyProviderKey,
} from '../types';

export interface ProviderDescriptor {
  key: Exclude<TelephonyProviderKey, 'mock'>;
  label: string;
  envKeys: string[];
  /** Webhook field names for the call id, numbers, status, durations and recording. */
  fields: { callId: string; from: string; to: string; status: string; direction?: string; duration?: string; talk?: string; recording?: string };
  /** Provider status value to our event type and end reason. */
  statusMap: Record<string, { type: TelephonyEvent['type']; endReason?: EndReason }>;
  signatureHeader?: string;
}

function str(v: unknown): string {
  return v === undefined || v === null ? '' : String(v);
}

export class StubTelephony implements TelephonyAdapter {
  readonly key: Exclude<TelephonyProviderKey, 'mock'>;
  readonly live: boolean;

  constructor(private readonly d: ProviderDescriptor) {
    this.key = d.key;
    this.live = process.env.LIVE_MODE === 'true' && d.envKeys.every((k) => !!process.env[k]);
  }

  private guard(): never {
    const missing = this.d.envKeys.filter((k) => !process.env[k]);
    if (process.env.LIVE_MODE !== 'true') missing.unshift('LIVE_MODE=true');
    if (missing.length) throw new TelephonyNotConfiguredError(this.key, missing);
    throw new Error(`${this.d.label} adapter: outbound calls are not implemented yet. See docs/adapters/telephony.md`);
  }

  async clickToCall(_req: ClickToCallRequest): Promise<ClickToCallResult> {
    return this.guard();
  }
  async bridge(req: ClickToCallRequest): Promise<ClickToCallResult> {
    return this.clickToCall(req);
  }
  async hangup(_providerCallId: string): Promise<void> {
    this.guard();
  }
  async allocateNumber(_opts: { orgId: string; label?: string }): Promise<AllocatedNumber> {
    return this.guard();
  }
  async releaseNumber(_number: string): Promise<void> {
    this.guard();
  }

  async parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWebhook> {
    if (this.d.signatureHeader) {
      const secret = process.env[`${this.key.toUpperCase()}_WEBHOOK_SECRET`];
      if (!secret || req.headers.get(this.d.signatureHeader) !== secret) throw new Error('Bad webhook signature');
    }
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      data = Object.fromEntries(new URLSearchParams(req.body));
    }
    for (const [k, v] of req.query) if (!(k in data)) data[k] = v;
    const f = this.d.fields;
    const status = str(data[f.status]).toLowerCase();
    const mapped = this.d.statusMap[status];
    if (!mapped) return { events: [] };
    const dir = str(f.direction ? data[f.direction] : '').toLowerCase().includes('in') ? 'inbound' : 'outbound';
    const ev: TelephonyEvent = {
      type: mapped.type,
      provider: this.key,
      providerCallId: str(data[f.callId]),
      direction: dir,
      from: str(data[f.from]),
      to: str(data[f.to]),
      at: new Date().toISOString(),
      raw: data,
    };
    if (mapped.endReason) ev.endReason = mapped.endReason;
    if (f.duration && data[f.duration] !== undefined) ev.durationSeconds = Number(data[f.duration]);
    if (f.talk && data[f.talk] !== undefined) ev.talkSeconds = Number(data[f.talk]);
    const rec = f.recording ? str(data[f.recording]) : '';
    const events = [ev];
    if (rec) events.push({ ...ev, type: 'recording.ready', recordingUrl: rec });
    return { events };
  }

  async fetchRecording(url: string): Promise<{ body: Buffer; contentType: string }> {
    if (!this.live) this.guard();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Recording download failed: ${res.status}`);
    return { body: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? 'audio/mpeg' };
  }
}

const ENDED = { type: 'call.ended' as const, endReason: 'completed' as const };
const NOANS = { type: 'call.ended' as const, endReason: 'no_answer' as const };
const BUSY = { type: 'call.ended' as const, endReason: 'busy' as const };
const FAIL = { type: 'call.ended' as const, endReason: 'failed' as const };
const ANS = { type: 'call.answered' as const };
const RING = { type: 'call.ringing' as const };
const MISSED = { type: 'call.missed' as const, endReason: 'no_answer' as const };

export const PROVIDERS: Record<Exclude<TelephonyProviderKey, 'mock'>, ProviderDescriptor> = {
  acefone: {
    key: 'acefone', label: 'Acefone', envKeys: ['ACEFONE_API_TOKEN'], signatureHeader: 'x-acefone-secret',
    fields: { callId: 'call_id', from: 'caller_id_number', to: 'call_to_number', status: 'call_status', direction: 'direction', duration: 'duration', talk: 'billsec', recording: 'recording_url' },
    statusMap: { ringing: RING, answered: ANS, completed: ENDED, missed: MISSED, noanswer: NOANS, busy: BUSY, failed: FAIL },
  },
  exotel: {
    key: 'exotel', label: 'Exotel', envKeys: ['EXOTEL_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN'],
    fields: { callId: 'CallSid', from: 'From', to: 'To', status: 'Status', direction: 'Direction', duration: 'DialCallDuration', talk: 'DialCallDuration', recording: 'RecordingUrl' },
    statusMap: { ringing: RING, 'in-progress': ANS, completed: ENDED, 'no-answer': NOANS, busy: BUSY, failed: FAIL, canceled: { type: 'call.ended', endReason: 'cancelled' } },
  },
  myoperator: {
    key: 'myoperator', label: 'MyOperator', envKeys: ['MYOPERATOR_API_KEY', 'MYOPERATOR_COMPANY_ID'],
    fields: { callId: 'uid', from: 'caller', to: 'receiver', status: 'status', direction: 'type', duration: 'duration', recording: 'recording' },
    statusMap: { ringing: RING, connected: ANS, answered: ENDED, missed: MISSED, 'not answered': NOANS, busy: BUSY },
  },
  tata_smartflo: {
    key: 'tata_smartflo', label: 'Tata Smartflo', envKeys: ['SMARTFLO_API_TOKEN'], signatureHeader: 'x-smartflo-secret',
    fields: { callId: 'uuid', from: 'caller_id_number', to: 'call_to_number', status: 'call_status', direction: 'direction', duration: 'duration', talk: 'billsec', recording: 'recording_url' },
    statusMap: { ringing: RING, answered: ENDED, missed: MISSED, noanswer: NOANS, busy: BUSY, failed: FAIL },
  },
  knowlarity: {
    key: 'knowlarity', label: 'Knowlarity', envKeys: ['KNOWLARITY_API_KEY', 'KNOWLARITY_SR_NUMBER'],
    fields: { callId: 'uuid', from: 'caller_id', to: 'destination', status: 'call_status', direction: 'call_type', duration: 'call_duration', recording: 'call_recording' },
    statusMap: { connected: ENDED, missed: MISSED, 'not connected': NOANS, busy: BUSY },
  },
  mcube: {
    key: 'mcube', label: 'MCUBE', envKeys: ['MCUBE_API_KEY'],
    fields: { callId: 'callid', from: 'callfrom', to: 'callto', status: 'dialstatus', direction: 'direction', duration: 'duration', recording: 'filename' },
    statusMap: { answer: ENDED, 'no answer': NOANS, busy: BUSY, cancel: { type: 'call.ended', endReason: 'cancelled' }, missed: MISSED },
  },
  twilio: {
    key: 'twilio', label: 'Twilio', envKeys: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
    fields: { callId: 'CallSid', from: 'From', to: 'To', status: 'CallStatus', direction: 'Direction', duration: 'CallDuration', talk: 'CallDuration', recording: 'RecordingUrl' },
    statusMap: { ringing: RING, 'in-progress': ANS, completed: ENDED, 'no-answer': NOANS, busy: BUSY, failed: FAIL, canceled: { type: 'call.ended', endReason: 'cancelled' } },
  },
  sip: {
    key: 'sip', label: 'Generic SIP', envKeys: ['SIP_GATEWAY_URL', 'SIP_API_TOKEN'], signatureHeader: 'x-sip-secret',
    fields: { callId: 'call_id', from: 'from', to: 'to', status: 'status', direction: 'direction', duration: 'duration', talk: 'talk_seconds', recording: 'recording_url' },
    statusMap: { ringing: RING, answered: ANS, completed: ENDED, missed: MISSED, no_answer: NOANS, busy: BUSY, failed: FAIL },
  },
};
