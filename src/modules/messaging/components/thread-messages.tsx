'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ThreadData } from '../types';
import { MessageBubble, type BubbleActions } from './message-bubble';

export function ThreadMessages({ thread, onOlder, className, onReply, onReact }: { thread: ThreadData | undefined; onOlder?: () => void; className?: string } & BubbleActions) {
  const ref = React.useRef<HTMLDivElement>(null);
  const count = thread?.messages.length ?? 0;
  const lastId = thread?.messages[count - 1]?.id;
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);
  return (
    <div ref={ref} className={cn('min-h-0 flex-1 overflow-auto bg-neutral-50/60 p-3 dark:bg-transparent', className)} data-testid="thread">
      {!thread ? <p className="text-center text-caption text-fg-muted">Loading messages</p> : null}
      {thread?.hasOlder && onOlder ? (
        <div className="mb-2 text-center">
          <Button size="sm" variant="ghost" onClick={onOlder}>
            Load older messages
          </Button>
        </div>
      ) : null}
      {thread && count === 0 ? <p className="text-center text-caption text-fg-muted">No messages yet. Start with a template.</p> : null}
      <ul className="flex flex-col gap-2" aria-live="polite">
        {thread?.messages.map((m) => <MessageBubble key={m.id} m={m} onReply={onReply} onReact={onReact} />)}
      </ul>
    </div>
  );
}

