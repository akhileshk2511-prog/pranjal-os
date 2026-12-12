// Mock telephony: no real calls. It simulates the lifecycle with pg-boss delayed jobs on `telephony.event`,
// which the worker hands to the same processor the provider webhook route uses.
//
// Outcome by the customer number's last digit (deterministic, handy in demos and tests):
//   0 -> no answer, 9 -> busy, 8 -> failed, anything else -> answered.
// Wall-clock timing is compressed by MOCK_TELEPHONY_TIME_SCALE (default 0.04, so a 2 minute call ends in about 5 s);
// reported durations are the realistic, uncompressed values.
import { createHash, randomInt } from 'node:crypto';
import { enqueue } from '@/lib/jobs';
import { toneWav } from './wav';
import type {
  AllocatedNumber,
  ClickToCallRequest,
  ClickToCallResult,
  EndReason,
  ParsedWebhook,
  TelephonyAdapter,
  TelephonyEvent,
} from './types';

export interface MockPlanStep {
  /** Seconds after the call starts (uncompressed). */
  atSeconds: number;
  event: TelephonyEvent;
}

function hashNum(s: string): number {
  return createHash('sha1').update(s).digest().readUInt32BE(0);
}

export function mockOutcome(customerNumber: string): EndReason {
  const last = customerNumber.replace(/\D/g, '').slice(-1);
  if (last === '0') return 'no_answer';
  if (last === '9') return 'busy';
  if (last === '8') return 'failed';
  return 'completed';
}

function timeScale(): number {
  const v = Number(process.env.MOCK_TELEPHONY_TIME_SCALE ?? '0.04');
  return Number.isFinite(v) && v >= 0 ? v : 0.04;
}

/** The full scripted lifecycle for an outbound mock call. Pure, unit tested. */
export function planOutbound(req: Pick<ClickToCallRequest, 'orgId' | 'callerId' | 'customerNumber' | 'agentNumber' | 'record'>, providerCallId: string, start: Date): MockPlanStep[] {
  const outcome = mockOutcome(req.customerNumber);
  const h = hashNum(providerCallId);
  const ring = 6 + (h % 12); // 6 to 17 s of ringing
  const base = { provider: 'mock' as const, providerCallId, orgId: req.orgId, direction: 'outbound' as const, from: req.callerId ?? req.agentNumber, to: req.customerNumber };
  const at = (s: number) => new Date(start.getTime() + s * 1000).toISOString();
  const steps: MockPlanStep[] = [{ atSeconds: 1, event: { ...base, type: 'call.ringing', at: at(1) } }];
  if (outcome !== 'completed') {
    const end = outcome === 'no_answer' ? 30 : outcome === 'busy' ? 4 : 2;
    steps.push({ atSeconds: end, event: { ...base, type: 'call.ended', at: at(end), endReason: outcome, durationSeconds: end, talkSeconds: 0 } });
    return steps;
  }
  const talk = 25 + (h % 200); // 25 s to about 4 min
  steps.push({ atSeconds: ring, event: { ...base, type: 'call.answered', at: at(ring) } });
  steps.push({ atSeconds: ring + talk, event: { ...base, type: 'call.ended', at: at(ring + talk), endReason: 'completed', durationSeconds: ring + talk, talkSeconds: talk } });
  if (req.record !== false) {
    steps.push({
      atSeconds: ring + talk + 2,
      event: { ...base, type: 'recording.ready', at: at(ring + talk + 2), recordingUrl: `mock://recording/${providerCallId}?seconds=${talk}`, recordingDurationSeconds: talk },
    });
  }
  return steps;
}

async function schedule(steps: MockPlanStep[]): Promise<void> {
  const scale = timeScale();
  for (const s of steps) {
    // pg-boss startAfter is in whole seconds; keep at least 1 s between steps so order holds.
    const delay = Math.max(0, Math.round(s.atSeconds * scale));
    await enqueue('telephony.event', { event: s.event }, { startAfter: delay, retryLimit: 0 });
  }
}

/** Orders delays so equal compressed delays still arrive in sequence (answered before ended). */
function spaced(steps: MockPlanStep[]): MockPlanStep[] {
  const scale = timeScale();
  // Start at 1 s so the first event never lands before the transaction that created the call commits.
  let last = 0;
  return steps.map((s) => {
    let d = Math.round(s.atSeconds * scale);
    if (d <= last) d = last + 1;
    last = d;
    return { ...s, atSeconds: scale > 0 ? d / scale : s.atSeconds };
  });
}

export class MockTelephony implements TelephonyAdapter {
  readonly key = 'mock' as const;
  readonly live = false;

  async clickToCall(req: ClickToCallRequest): Promise<ClickToCallResult> {
    const providerCallId = `mock_${req.callId}`;
    await schedule(spaced(planOutbound(req, providerCallId, new Date())));
    return { providerCallId, status: 'queued' };
  }

  async bridge(req: ClickToCallRequest): Promise<ClickToCallResult> {
    return this.clickToCall({ ...req, insta: true });
  }

  async hangup(providerCallId: string): Promise<void> {
    // The worker ignores later scripted events once a call is ended, so an immediate end is enough.
    await enqueue('telephony.event', {
      event: { type: 'call.ended', provider: 'mock', providerCallId, direction: 'outbound', from: '', to: '', at: new Date().toISOString(), endReason: 'cancelled' },
    });
  }

  async allocateNumber(_opts: { orgId: string; label?: string; prefix?: string }): Promise<AllocatedNumber> {
    // Fake Mumbai landline range that no real subscriber uses in demos: +91 22 4000 XXXX.
    const n = String(randomInt(0, 10000)).padStart(4, '0');
    return { number: `+91224000${n}`, provider: 'mock', providerRef: `mock-num-${n}` };
  }

  async releaseNumber(_number: string): Promise<void> {}

  async parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWebhook> {
    const secret = process.env.TELEPHONY_WEBHOOK_SECRET ?? process.env.AUTH_SECRET ?? '';
    if (!secret || req.headers.get('x-telephony-secret') !== secret) throw new Error('Bad webhook signature');
    const parsed = JSON.parse(req.body) as { events?: TelephonyEvent[] } | TelephonyEvent;
    const events = 'events' in parsed && Array.isArray(parsed.events) ? parsed.events : [parsed as TelephonyEvent];
    return { events: events.map((e) => ({ ...e, provider: 'mock' })) };
  }

  async fetchRecording(url: string): Promise<{ body: Buffer; contentType: string }> {
    const u = new URL(url);
    const seconds = Number(u.searchParams.get('seconds') ?? '10');
    // Keep stored files small: at most 12 s of tone whatever the call length.
    return { body: toneWav(Math.min(12, Math.max(2, seconds / 10)), hashNum(url)), contentType: 'audio/wav' };
  }
}

/** Simulate an inbound call to one of our numbers (Integrations Playground, M5). answered=false makes it a missed call. */
export async function simulateInbound(opts: {
  orgId: string;
  from: string;
  to: string;
  answered?: boolean;
  talkSeconds?: number;
  agentUserId?: string;
}): Promise<{ providerCallId: string }> {
  const providerCallId = `mock_in_${Date.now().toString(36)}${randomInt(0, 1e6).toString(36)}`;
  const start = new Date();
  const at = (s: number) => new Date(start.getTime() + s * 1000).toISOString();
  const base = { provider: 'mock' as const, providerCallId, orgId: opts.orgId, direction: 'inbound' as const, from: opts.from, to: opts.to, raw: opts.agentUserId ? { agentUserId: opts.agentUserId } : {} };
  const steps: MockPlanStep[] = [{ atSeconds: 0, event: { ...base, type: 'call.ringing', at: at(0) } }];
  if (opts.answered === false) {
    steps.push({ atSeconds: 20, event: { ...base, type: 'call.missed', at: at(20), endReason: 'no_answer', durationSeconds: 20, talkSeconds: 0 } });
  } else {
    const talk = opts.talkSeconds ?? 90;
    steps.push({ atSeconds: 5, event: { ...base, type: 'call.answered', at: at(5) } });
    steps.push({ atSeconds: 5 + talk, event: { ...base, type: 'call.ended', at: at(5 + talk), endReason: 'completed', durationSeconds: 5 + talk, talkSeconds: talk } });
    steps.push({ atSeconds: 7 + talk, event: { ...base, type: 'recording.ready', at: at(7 + talk), recordingUrl: `mock://recording/${providerCallId}?seconds=${talk}`, recordingDurationSeconds: talk } });
  }
  await schedule(spaced(steps));
  return { providerCallId };
}

/** Shorthand for a missed inbound call. */
export function simulateMissed(opts: { orgId: string; from: string; to: string }): Promise<{ providerCallId: string }> {
  return simulateInbound({ ...opts, answered: false });
}
