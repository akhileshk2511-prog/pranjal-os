// Leegality e-sign, live only. Not wired to a real account yet: it refuses to run unless LIVE_MODE=true and
// LEEGALITY_API_KEY is set, and even then throws until the integration is completed and tested with the user.
import { EsignNotConfiguredError, type EsignAdapter, type EsignEnvelope } from './types';

export class LeegalityEsign implements EsignAdapter {
  readonly name = 'leegality';
  get live(): boolean {
    return process.env.LIVE_MODE === 'true' && Boolean(process.env.LEEGALITY_API_KEY);
  }
  async send(): Promise<EsignEnvelope> {
    throw new EsignNotConfiguredError('Leegality');
  }
  async status(): Promise<EsignEnvelope> {
    throw new EsignNotConfiguredError('Leegality');
  }
}
