// MSG91 adapter (DLT compliant). Inert unless LIVE_MODE=true and MSG91_AUTH_KEY is set.
// Endpoint and payload follow MSG91's v2 sendsms API; verify against their current docs before go-live.
import { smsSegments } from './dlt';
import { SmsNotConfiguredError, type SmsAdapter, type SmsSendInput, type SmsSendResult } from './types';

export class Msg91Sms implements SmsAdapter {
  readonly key = 'msg91' as const;
  get live(): boolean {
    return process.env.LIVE_MODE === 'true' && !!process.env.MSG91_AUTH_KEY;
  }
  async send(input: SmsSendInput): Promise<SmsSendResult> {
    if (!this.live) throw new SmsNotConfiguredError('MSG91');
    const res = await fetch('https://control.msg91.com/api/v2/sendsms', {
      method: 'POST',
      headers: { authkey: process.env.MSG91_AUTH_KEY!, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: input.senderId,
        route: input.kind === 'promotional' ? '1' : '4',
        country: '91',
        DLT_TE_ID: input.dltTemplateId,
        PE_ID: input.dltEntityId ?? process.env.DLT_ENTITY_ID,
        sms: [{ message: input.body, to: [input.to.replace(/^\+/, '')] }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || json.type === 'error') {
      return { providerMessageId: '', status: 'failed', segments: smsSegments(input.body).segments, error: json.message ?? `HTTP ${res.status}` };
    }
    return { providerMessageId: json.message ?? '', status: 'queued', segments: smsSegments(input.body).segments };
  }
}
