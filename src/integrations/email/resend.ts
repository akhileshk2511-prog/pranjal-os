// Resend adapter. Inert unless LIVE_MODE=true and RESEND_API_KEY is set.
import { EmailNotConfiguredError, type EmailAdapter, type EmailSendInput, type EmailSendResult } from './types';

const fmt = (a: { email: string; name?: string }) => (a.name ? `${a.name} <${a.email}>` : a.email);

export class ResendEmail implements EmailAdapter {
  readonly key = 'resend' as const;
  get live(): boolean {
    return process.env.LIVE_MODE === 'true' && !!process.env.RESEND_API_KEY;
  }
  async send(input: EmailSendInput): Promise<EmailSendResult> {
    if (!this.live) throw new EmailNotConfiguredError('Resend');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: fmt(input.from),
        to: [fmt(input.to)],
        reply_to: input.replyTo,
        subject: input.subject,
        html: input.html,
        text: input.text,
        headers: input.headers,
        tags: input.tags ? Object.entries(input.tags).map(([name, value]) => ({ name, value })) : undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) return { providerMessageId: '', status: 'failed', error: json.message ?? `HTTP ${res.status}` };
    return { providerMessageId: json.id ?? '', status: 'sent' };
  }
}
