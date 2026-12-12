'use client';
import * as React from 'react';
import { EmptyState } from '@/components/brand/empty-state';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface MailItem {
  id: string;
  at: string;
  to: string;
  from: string;
  subject: string;
  html: string;
  headers: Record<string, string>;
}

export function MailboxView({ mails }: { mails: MailItem[] }) {
  const [sel, setSel] = React.useState(mails[0]?.id ?? null);
  const cur = mails.find((m) => m.id === sel);
  if (!mails.length) return <EmptyState title="No emails yet" description="Send a test email or an email campaign; it lands here." />;
  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <ul className="flex max-h-[75vh] flex-col overflow-auto rounded-lg border border-border" data-testid="mailbox-list">
        {mails.map((m) => (
          <li key={m.id}>
            <button onClick={() => setSel(m.id)} className={cn('flex w-full flex-col gap-0.5 border-b border-border px-3 py-2 text-left', sel === m.id && 'bg-brand-50 dark:bg-brand-800')}>
              <span className="truncate text-ui-sm font-medium">{m.subject}</span>
              <span className="truncate text-caption text-fg-muted">
                To {m.to}, {formatDate(m.at)} {formatTime(m.at)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {cur ? (
        <section className="flex flex-col gap-2" aria-label="Email">
          <div className="text-ui-sm">
            <p>
              <strong>{cur.subject}</strong>
            </p>
            <p className="text-fg-muted">
              From {cur.from} to {cur.to}
            </p>
            {cur.headers['List-Unsubscribe'] ? <p className="text-caption text-fg-muted">List-Unsubscribe: {cur.headers['List-Unsubscribe']}</p> : null}
          </div>
          <iframe title={cur.subject} srcDoc={cur.html} sandbox="allow-popups allow-popups-to-escape-sandbox" className="h-[70vh] w-full rounded-lg border border-border bg-white" />
        </section>
      ) : null}
    </div>
  );
}
