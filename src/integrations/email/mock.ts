// Dev mailbox: every email is written to storage/mailbox as JSON and shown at /app/dev/mailbox. Nothing is sent.
import 'server-only';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { EmailAdapter, EmailSendInput, EmailSendResult, MailboxEntry } from './types';

const DIR = join(process.cwd(), process.env.STORAGE_DIR ?? 'storage', 'mailbox');

export class MockEmail implements EmailAdapter {
  readonly key = 'mock' as const;
  readonly live = false;
  async send(input: EmailSendInput): Promise<EmailSendResult> {
    const at = new Date().toISOString();
    const id = `mock-mail-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await mkdir(DIR, { recursive: true });
    const entry: MailboxEntry = { ...input, id, at };
    await writeFile(join(DIR, `${at.replace(/[:.]/g, '-')}_${id}.json`), JSON.stringify(entry));
    if (input.to.email.endsWith('@bounce.example.com')) return { providerMessageId: id, status: 'failed', error: 'Mock hard bounce' };
    return { providerMessageId: id, status: 'sent' };
  }
}

/** Newest first. */
export async function listMailbox(limit = 100): Promise<MailboxEntry[]> {
  let files: string[];
  try {
    files = await readdir(DIR);
  } catch {
    return [];
  }
  const recent = files.filter((f) => f.endsWith('.json')).sort().reverse().slice(0, limit);
  const out: MailboxEntry[] = [];
  for (const f of recent) {
    try {
      out.push(JSON.parse(await readFile(join(DIR, f), 'utf8')) as MailboxEntry);
    } catch {
      // a half-written file; skip it
    }
  }
  return out;
}
