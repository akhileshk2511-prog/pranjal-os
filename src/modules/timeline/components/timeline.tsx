'use client';
// Reusable activity timeline: <Timeline subject={{ type: 'lead', id }} />.
// Keyset pagination, filter chips, day grouping, pinned strip, realtime append on lead:{id},
// and a sticky note composer with @mentions (lead subjects only).
import * as React from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useRealtime } from '@/lib/realtime/client';
import { cn } from '@/lib/utils';
import { addLeadNote, fetchActivity, fetchTimeline, setActivityPinned } from '../actions';
import { insertTimelineItem, removeTimelineItem, setTimelinePinned } from '../cache';
import { timelineKey } from '../keys';
import { FILTER_LABELS, groupByDay } from '../service';
import { ACTIVITY_PINNED_EVENT, TIMELINE_EVENT, type MentionUser, type TimelineFilter, type TimelineItem, type TimelineSubject } from '../types';
import { ActivityItem } from './activity-item';

const FILTERS: TimelineFilter[] = ['all', 'calls', 'messages', 'notes', 'tasks', 'visits', 'system'];

export function composerId(subject: TimelineSubject): string {
  return `timeline-composer-${subject.id}`;
}

export function Timeline({
  subject,
  mentionUsers = [],
  me,
  composer = subject.type === 'lead',
  className,
}: {
  subject: TimelineSubject;
  mentionUsers?: MentionUser[];
  me?: { id: string; name: string };
  composer?: boolean;
  className?: string;
}) {
  const qc = useQueryClient();
  const [filter, setFilter] = React.useState<TimelineFilter>('all');
  const q = useInfiniteQuery({
    queryKey: timelineKey(subject, filter),
    queryFn: ({ pageParam }) => fetchTimeline({ subject, filter, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 30_000,
  });

  useRealtime(subject.type === 'lead' ? `lead:${subject.id}` : null, (e) => {
    if (e.event === TIMELINE_EVENT) {
      const data = e.data as TimelineItem | { id: string };
      if (e.truncated || !('type' in data)) {
        void fetchActivity(data.id, subject.id).then((item) => item && insertTimelineItem(qc, subject, item));
        return;
      }
      const clientId = (data.meta as { clientId?: string | null }).clientId;
      insertTimelineItem(qc, subject, data, clientId ? `pending-${clientId}` : undefined);
    } else if (e.event === ACTIVITY_PINNED_EVENT) {
      const d = e.data as { id: string; pinned: boolean };
      setTimelinePinned(qc, subject, d.id, d.pinned);
    }
  });

  const items = React.useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const pinned = q.data?.pages[0]?.pinned ?? [];
  const groups = React.useMemo(() => groupByDay(items), [items]);
  const mentionNames = React.useMemo(() => mentionUsers.map((u) => u.fullName), [mentionUsers]);

  const onPin = React.useCallback(
    async (item: TimelineItem, next: boolean) => {
      if (!item.leadId) return;
      setTimelinePinned(qc, subject, item.id, next);
      const res = await setActivityPinned({ activityId: item.id, leadId: item.leadId, pinned: next });
      if (!res.ok) {
        setTimelinePinned(qc, subject, item.id, !next);
        toast.error(res.error);
      }
    },
    [qc, subject],
  );

  return (
    <section className={cn('flex min-h-0 flex-col', className)} aria-label="Timeline" data-testid="timeline">
      {composer && subject.type === 'lead' && <NoteComposer leadId={subject.id} users={mentionUsers} me={me} />}
      <div className="flex flex-wrap gap-1 px-1 py-2" role="tablist" aria-label="Filter activity">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
              filter === f ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-100',
            )}
          >
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {pinned.length > 0 && filter === 'all' && (
        <div className="mb-2 rounded-md border border-warning/30 bg-warning/5 px-3" data-testid="timeline-pinned">
          <ul>
            {pinned.map((it) => (
              <ActivityItem key={`pin-${it.id}`} item={it} mentionNames={mentionNames} onPin={onPin} />
            ))}
          </ul>
        </div>
      )}

      {q.isPending ? (
        <TimelineSkeleton />
      ) : items.length === 0 ? (
        <p className="px-1 py-8 text-center text-sm text-neutral-500">No activity yet.</p>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.key}>
              <h4 className="sticky top-0 z-[1] bg-white/95 px-1 py-1 text-xs font-medium text-neutral-500 backdrop-blur">{g.label}</h4>
              <ul className="divide-y divide-neutral-100">
                {g.items.map((it) => (
                  <ActivityItem key={it.id} item={it} mentionNames={mentionNames} onPin={onPin} pending={it.id.startsWith('pending-')} />
                ))}
              </ul>
            </div>
          ))}
          {q.hasNextPage && (
            <div className="flex justify-center py-2">
              <Button variant="ghost" size="sm" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                {q.isFetchingNextPage ? <Loader2 className="animate-spin" aria-hidden /> : null} Load older activity
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function TimelineSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex gap-3">
          <div className="size-7 animate-pulse rounded-full bg-neutral-100" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3 w-1/3 animate-pulse rounded bg-neutral-100" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Finds an "@partial" token that ends at the caret. */
function mentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)@([\p{L}.'-]*(?: [\p{L}.'-]*)?)$/u.exec(before);
  if (!m) return null;
  return { start: caret - m[2]!.length - 1, query: m[2]!.toLowerCase() };
}

function NoteComposer({ leadId, users, me }: { leadId: string; users: MentionUser[]; me?: { id: string; name: string } }) {
  const qc = useQueryClient();
  const subject = React.useMemo<TimelineSubject>(() => ({ type: 'lead', id: leadId }), [leadId]);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = React.useState('');
  const [mention, setMention] = React.useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  const suggestions = React.useMemo(() => {
    if (!mention) return [];
    return users
      .filter((u) => u.id !== me?.id && u.fullName.toLowerCase().split(' ').some((w) => w.startsWith(mention.query.split(' ')[0] ?? '')) &&
        u.fullName.toLowerCase().includes(mention.query))
      .slice(0, 6);
  }, [mention, users, me?.id]);

  const pick = (u: MentionUser) => {
    if (!mention) return;
    const el = ref.current;
    const caret = el?.selectionStart ?? body.length;
    const next = `${body.slice(0, mention.start)}@${u.fullName} ${body.slice(caret)}`;
    setBody(next);
    setMention(null);
    const pos = mention.start + u.fullName.length + 2;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const submit = async () => {
    const text = body.trim();
    if (!text || busy) return;
    const clientId = crypto.randomUUID();
    const pendingId = `pending-${clientId}`;
    insertTimelineItem(qc, subject, {
      id: pendingId, type: 'note', title: 'Note', body: text, meta: { clientId }, occurredAt: new Date().toISOString(),
      isPinned: false, actorUserId: me?.id ?? null, actorName: me?.name ?? 'You', leadId, refTable: null, refId: null,
    });
    setBody('');
    setMention(null);
    setBusy(true);
    const res = await addLeadNote({ leadId, body: text, clientId });
    setBusy(false);
    if (res.ok) {
      insertTimelineItem(qc, subject, res.data, pendingId);
    } else {
      removeTimelineItem(qc, subject, pendingId);
      setBody(text);
      toast.error(res.error);
    }
  };

  return (
    <div className="sticky top-0 z-[2] border-b border-neutral-100 bg-white pb-2">
      <div className="relative">
        <Textarea
          id={composerId(subject)}
          ref={ref}
          value={body}
          rows={2}
          placeholder="Add a note. Type @ to mention a teammate. Ctrl+Enter to save."
          aria-label="Add a note"
          data-testid="note-composer"
          className="min-h-[60px] resize-none pr-12 text-sm"
          onChange={(e) => {
            setBody(e.target.value);
            setMention(mentionQuery(e.target.value, e.target.selectionStart ?? e.target.value.length));
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (suggestions.length && mention) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + suggestions.length) % suggestions.length); return; }
              if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(suggestions[active]!); return; }
              if (e.key === 'Escape') { e.preventDefault(); setMention(null); return; }
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); }
            if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
          }}
        />
        <Button
          type="button"
          size="icon-sm"
          variant="primary"
          className="absolute bottom-2 right-2"
          aria-label="Save note"
          data-testid="note-submit"
          disabled={!body.trim()}
          onClick={() => void submit()}
        >
          <Send aria-hidden />
        </Button>
        {suggestions.length > 0 && mention && (
          <ul role="listbox" aria-label="Mention a teammate" className="absolute left-2 top-full z-20 mt-1 w-64 rounded-md border border-neutral-200 bg-white py-1 shadow-lg">
            {suggestions.map((u, i) => (
              <li key={u.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={cn('w-full px-3 py-1.5 text-left text-sm', i === active ? 'bg-neutral-100' : 'hover:bg-neutral-50')}
                  onMouseDown={(e) => { e.preventDefault(); pick(u); }}
                >
                  {u.fullName}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
