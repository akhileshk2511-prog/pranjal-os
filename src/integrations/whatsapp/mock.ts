// Mock WhatsApp: nothing leaves the machine. Each send returns a fake wamid and schedules delivery receipts,
// read receipts and (usually) a customer reply as pg-boss delayed jobs on `whatsapp.event`. The worker hands
// them to the same processor the real webhook route uses, so the inbox, ticks and realtime run end to end.
//
// Outcome by the customer number's last digit (deterministic, handy in demos and tests):
//   8 -> failed, 0 -> delivered but never read, 9 -> read but no reply, anything else -> read and a sample reply.
// Timing is scaled by MOCK_WHATSAPP_TIME_SCALE (default 1: delivered ~1 s, read ~2 s, reply ~4 s).
// MOCK_WHATSAPP_AUTOREPLY=off turns the sample replies off.
import { createHash, randomUUID } from 'node:crypto';
import { enqueue } from '@/lib/jobs';
import { parseCloudWebhook } from './cloud';
import type {
  ParsedWaWebhook,
  SendInteractiveRequest,
  SendMediaRequest,
  SendResult,
  SendTemplateRequest,
  SendTextRequest,
  WaEvent,
  WaReferral,
  WhatsAppAdapter,
} from './types';

export type MockOutcome = 'read_reply' | 'read' | 'delivered' | 'failed';

export function mockWaOutcome(to: string): MockOutcome {
  const last = to.replace(/\D/g, '').slice(-1);
  if (last === '8') return 'failed';
  if (last === '0') return 'delivered';
  if (last === '9') return 'read';
  return 'read_reply';
}

const REPLIES = [
  'Thanks. Is this still available? (sample reply)',
  'Can I visit this weekend? (sample reply)',
  'What is the final rent? (sample reply)',
  'Please share more photos. (sample reply)',
  'Is the society pet friendly? (sample reply)',
  'Okay, call me after 6 pm. (sample reply)',
];

export function mockReplyText(seed: string): string {
  const h = createHash('sha1').update(seed).digest().readUInt32BE(0);
  return REPLIES[h % REPLIES.length]!;
}

function scale(): number {
  const v = Number(process.env.MOCK_WHATSAPP_TIME_SCALE ?? '1');
  return Number.isFinite(v) && v >= 0 ? v : 1;
}

export interface MockStep {
  afterSeconds: number;
  event: WaEvent;
}

/** The scripted receipts and reply for one outbound message. Pure, unit tested. */
export function planMockSend(req: { orgId: string; to: string }, providerMessageId: string, start: Date, autoReply = process.env.MOCK_WHATSAPP_AUTOREPLY !== 'off'): MockStep[] {
  const o = mockWaOutcome(req.to);
  const at = (s: number) => new Date(start.getTime() + s * 1000).toISOString();
  const st = (s: number, status: 'delivered' | 'read' | 'failed', error?: string): MockStep => ({
    afterSeconds: s,
    event: { type: 'status', provider: 'mock', orgId: req.orgId, providerMessageId, status, at: at(s), ...(error ? { error } : {}) },
  });
  if (o === 'failed') return [st(1, 'failed', 'Mock: this number is not on WhatsApp (numbers ending 8 fail)')];
  const steps = [st(1, 'delivered')];
  if (o === 'delivered') return steps;
  steps.push(st(2, 'read'));
  if (o === 'read' || !autoReply) return steps;
  steps.push({
    afterSeconds: 4,
    event: {
      type: 'message',
      provider: 'mock',
      orgId: req.orgId,
      externalId: `wamid.mock.in.${randomUUID()}`,
      from: `+${req.to.replace(/\D/g, '')}`,
      at: at(4),
      kind: 'text',
      text: mockReplyText(providerMessageId),
    },
  });
  return steps;
}

async function schedule(steps: MockStep[]): Promise<void> {
  const k = scale();
  for (const s of steps) {
    await enqueue('whatsapp.event', { event: s.event }, { startAfter: Math.max(0, Math.round(s.afterSeconds * k)), retryLimit: 0 });
  }
}

/** Deliver a customer message into the inbox as if it came from WhatsApp (Playground, demos, tests). */
export async function simulateInboundWhatsApp(o: { orgId: string; from: string; text: string; name?: string; delaySeconds?: number; referral?: WaReferral }): Promise<{ externalId: string }> {
  const externalId = `wamid.mock.in.${randomUUID()}`;
  const event: WaEvent = {
    type: 'message',
    provider: 'mock',
    orgId: o.orgId,
    externalId,
    from: `+${o.from.replace(/\D/g, '')}`,
    at: new Date().toISOString(),
    kind: 'text',
    text: o.text,
    ...(o.name ? { profileName: o.name } : {}),
    ...(o.referral ? { referral: o.referral } : {}),
  };
  await enqueue('whatsapp.event', { event }, { startAfter: o.delaySeconds ?? 0, retryLimit: 0 });
  return { externalId };
}

export class MockWhatsApp implements WhatsAppAdapter {
  readonly key = 'mock' as const;
  readonly live = false;

  private async send(req: { orgId: string; to: string }): Promise<SendResult> {
    const id = `wamid.mock.${randomUUID()}`;
    await schedule(planMockSend(req, id, new Date()));
    return { providerMessageId: id, status: 'sent' };
  }
  sendText(req: SendTextRequest) {
    return this.send(req);
  }
  sendTemplate(req: SendTemplateRequest) {
    return this.send(req);
  }
  sendMedia(req: SendMediaRequest) {
    return this.send(req);
  }
  sendInteractive(req: SendInteractiveRequest) {
    return this.send(req);
  }
  async sendReaction(): Promise<SendResult> {
    return { providerMessageId: `wamid.mock.${randomUUID()}`, status: 'sent' };
  }
  async markRead(): Promise<void> {
    /* nothing to tell a mock customer */
  }
  async parseWebhook(req: { headers: Headers; body: string; query: URLSearchParams }): Promise<ParsedWaWebhook> {
    // Signature checks happen in the webhook route (per-org secret); the mock only parses Cloud API bodies.
    void req.headers;
    let body: unknown = null;
    try {
      body = JSON.parse(req.body);
    } catch {
      /* empty */
    }
    return { events: parseCloudWebhook(body, 'mock') };
  }
}
