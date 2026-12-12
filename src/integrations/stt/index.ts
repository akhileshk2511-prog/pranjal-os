// Speech-to-text adapter for call recordings. Only the offline mock exists today: it writes a believable,
// clearly synthetic transcript from what the CRM already knows, so the pipeline (summary, extraction, sentiment,
// QA) runs end to end in dev. A real provider plugs in here behind LIVE_MODE=true plus its key.
import 'server-only';
import { stableHash } from '@/integrations/llm/mock';

export interface SttSegment {
  speaker: 'agent' | 'client';
  start: number;
  end: number;
  text: string;
}

export interface SttInput {
  callId: string;
  durationSeconds: number;
  /** Things the mock weaves in. A real provider ignores these and listens to the audio. */
  hints: {
    agentFirstName?: string | null;
    clientFirstName?: string | null;
    intent?: 'buy' | 'rent' | 'lease' | 'sell' | 'let' | null;
    bhk?: number | null;
    budgetLakh?: number | null;
    rentThousand?: number | null;
    area?: string | null;
  };
}

export interface SttResult {
  provider: 'mock';
  language: string;
  text: string;
  segments: SttSegment[];
}

export class SttNotConfiguredError extends Error {
  constructor() {
    super('No speech-to-text provider is set up. Add one in Settings, Integrations.');
    this.name = 'SttNotConfiguredError';
  }
}

export function sttMode(): 'mock' {
  return 'mock';
}

export async function transcribe(input: SttInput): Promise<SttResult> {
  if (process.env.LIVE_MODE === 'true' && process.env.STT_PROVIDER && process.env.STT_PROVIDER !== 'mock') throw new SttNotConfiguredError();
  return mockTranscribe(input);
}

/** Deterministic mock transcript (exported for tests). */
export function mockTranscribe(input: SttInput): SttResult {
  const h = input.hints;
  const agent = h.agentFirstName || 'Agent';
  const client = h.clientFirstName || 'there';
  const area = h.area || 'Andheri West';
  const bhk = h.bhk ? `${h.bhk} BHK` : '2 BHK';
  const renting = h.intent === 'rent' || h.intent === 'lease';
  const money = renting ? (h.rentThousand ? `${h.rentThousand} thousand a month` : '60 thousand a month') : h.budgetLakh ? `${h.budgetLakh} lakh` : '1.8 crore';
  const variant = stableHash(input.callId) % 3;
  const objection =
    variant === 0
      ? 'The last flat I saw was too small for the price, so I want a better layout.'
      : variant === 1
        ? 'Maintenance should not be too high, and I need parking.'
        : 'I am a little worried about the deposit, can the owner be flexible?';
  const close = variant === 2 ? 'Okay, let me think and call you back.' : 'Saturday morning works, please send the details on WhatsApp.';
  const lines: [SttSegment['speaker'], string][] = [
    ['agent', `Hello ${client}, this is ${agent} from the property team. Is this a good time to talk?`],
    ['client', 'Yes, go ahead.'],
    ['agent', `You enquired about a ${bhk} ${renting ? 'to rent' : 'to buy'} in ${area}. What budget are you looking at?`],
    ['client', `Around ${money}. ${bhk} in ${area} is what I want, close to the station if possible.`],
    ['client', objection],
    ['agent', 'Understood. I have two options that fit. Can we plan a site visit this weekend?'],
    ['client', close],
    ['agent', 'Thank you, I will share the options right away.'],
  ];
  const total = Math.max(30, input.durationSeconds || 90);
  const step = total / lines.length;
  const segments = lines.map(([speaker, text], i) => ({ speaker, text, start: Math.round(i * step), end: Math.round((i + 1) * step) }));
  return { provider: 'mock', language: 'en-IN', segments, text: segments.map((s) => `${s.speaker === 'agent' ? 'Agent' : 'Client'}: ${s.text}`).join('\n') };
}
