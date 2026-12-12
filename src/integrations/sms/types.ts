// SMS adapter contract. India: every commercial SMS needs a DLT-registered header (sender id) and template id.
export type SmsKind = 'transactional' | 'service_implicit' | 'service_explicit' | 'promotional';

export interface SmsSendInput {
  /** E.164, e.g. +919000001234 */
  to: string;
  body: string;
  /** 6 character DLT header, e.g. PRNJAL. Promotional headers are numeric. */
  senderId: string;
  dltTemplateId: string;
  dltEntityId?: string;
  kind: SmsKind;
  /** Our message id, echoed back on delivery reports. */
  ref?: string;
}

export interface SmsSendResult {
  providerMessageId: string;
  status: 'queued' | 'sent' | 'failed';
  segments: number;
  error?: string;
}

export interface SmsAdapter {
  key: 'mock' | 'msg91';
  /** True only when LIVE_MODE=true and the provider keys are present. */
  live: boolean;
  send(input: SmsSendInput): Promise<SmsSendResult>;
}

export class SmsNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider} is not configured. Set LIVE_MODE=true and the provider keys to send real SMS.`);
    this.name = 'SmsNotConfiguredError';
  }
}
