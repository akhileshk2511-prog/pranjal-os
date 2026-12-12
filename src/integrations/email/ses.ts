// Amazon SES adapter placeholder. SES needs SigV4 signing; add @aws-sdk/client-sesv2 when SES is chosen.
import { EmailNotConfiguredError, type EmailAdapter, type EmailSendResult } from './types';

export class SesEmail implements EmailAdapter {
  readonly key = 'ses' as const;
  readonly live = false;
  async send(): Promise<EmailSendResult> {
    throw new EmailNotConfiguredError('Amazon SES');
  }
}
