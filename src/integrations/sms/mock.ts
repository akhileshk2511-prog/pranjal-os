// Dev SMS: never leaves the machine. Logs one line and returns a fake provider id.
import { smsSegments } from './dlt';
import type { SmsAdapter, SmsSendInput, SmsSendResult } from './types';

export const mockSmsOutbox: { at: string; input: SmsSendInput; id: string }[] = [];

export class MockSms implements SmsAdapter {
  readonly key = 'mock' as const;
  readonly live = false;
  async send(input: SmsSendInput): Promise<SmsSendResult> {
    const id = `mock-sms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    mockSmsOutbox.unshift({ at: new Date().toISOString(), input, id });
    if (mockSmsOutbox.length > 200) mockSmsOutbox.length = 200;
    // A number ending 0000 simulates an operator failure in dev.
    if (input.to.endsWith('0000')) return { providerMessageId: id, status: 'failed', segments: 1, error: 'Mock operator rejected the number' };
    return { providerMessageId: id, status: 'sent', segments: smsSegments(input.body).segments };
  }
}
