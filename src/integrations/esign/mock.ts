// Mock e-sign: keeps envelopes in memory, signs when told to (dev button or test), never contacts anyone.
import { createHash } from 'node:crypto';
import type { EsignAdapter, EsignEnvelope, EsignRequest } from './types';

const envelopes = new Map<string, EsignEnvelope & { reference: string; signers: number }>();

export class MockEsign implements EsignAdapter {
  readonly name = 'mock';
  readonly live = false;

  async send(req: EsignRequest): Promise<EsignEnvelope> {
    const hash = createHash('sha256').update(req.pdf).digest('hex').slice(0, 10);
    const ref = `mock_esign_${req.reference.slice(-8)}_${hash}`;
    const env = { provider: 'mock', ref, status: 'sent' as const, signUrl: null, reference: req.reference, signers: req.signers.length };
    envelopes.set(ref, env);
    return { provider: env.provider, ref, status: env.status, signUrl: null };
  }

  async status(ref: string): Promise<EsignEnvelope> {
    const e = envelopes.get(ref);
    return { provider: 'mock', ref, status: e?.status ?? 'sent', signUrl: null };
  }

  /** Dev and test helper: mark an envelope signed or declined. */
  complete(ref: string, outcome: 'signed' | 'declined'): EsignEnvelope {
    const e = envelopes.get(ref) ?? { provider: 'mock', ref, status: 'sent' as const, signUrl: null, reference: '', signers: 1 };
    const next = { ...e, status: outcome };
    envelopes.set(ref, next);
    return { provider: 'mock', ref, status: outcome, signUrl: null };
  }
}
