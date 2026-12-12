// Email adapter contract (Resend, SES or the dev mailbox).
export interface EmailAddress {
  email: string;
  name?: string;
}

export interface EmailSendInput {
  to: EmailAddress;
  from: EmailAddress;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** List-Unsubscribe and similar headers for bulk mail. */
  headers?: Record<string, string>;
  /** Our message id, echoed back on webhooks. */
  ref?: string;
  tags?: Record<string, string>;
}

export interface EmailSendResult {
  providerMessageId: string;
  status: 'queued' | 'sent' | 'failed';
  error?: string;
}

export interface EmailAdapter {
  key: 'mock' | 'resend' | 'ses';
  live: boolean;
  send(input: EmailSendInput): Promise<EmailSendResult>;
}

export interface MailboxEntry extends EmailSendInput {
  id: string;
  at: string;
}

export class EmailNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider} is not configured. Set LIVE_MODE=true and the provider keys to send real email.`);
    this.name = 'EmailNotConfiguredError';
  }
}
