'use client';
// Grouped task list: Overdue (red), Today, Tomorrow, Upcoming, No date, Done. Complete with a 6 second Undo,
// snooze presets, one-tap call (tel: link until M6 click-to-call), edit in TaskDialog.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlarmClock, MoreHorizontal, Pencil, Phone, Plus, Repeat, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { completeTask, deleteTask, snoozeTask } from '../actions';
import type { TaskRow } from '../queries';
import { duePresets, GROUP_LABEL, GROUP_ORDER, groupTasks, TASK_TYPE_LABEL, type TaskGroup, type TaskType } from '../service';
import { TaskDialog, type TaskDialogValue } from './task-dialog';

export function TaskList({
  tasks: initial,
  assignees,
  showAssignee = false,
  newTask,
  contactName,
  compact = false,
}: {
  tasks: TaskRow[];
  assignees?: { id: string; name: string }[];
  showAssignee?: boolean;
  /** Defaults for the New task button (e.g. leadId on a lead record). Omit to hide the button. */
  newTask?: TaskDialogValue;
  contactName?: string | null;
  compact?: boolean;
}) {
  const router = useRouter();
  const [tasks, setTasks] = React.useState(initial);
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setTasks(initial);
  }
  // Grouping depends on the clock: compute after mount so server and client markup agree.
  const [now, setNow] = React.useState<Date | null>(null);
  React.useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  const [dialog, setDialog] = React.useState<TaskDialogValue | null>(null);
  const [, startTransition] = React.useTransition();

  const patch = (id: string, p: Partial<TaskRow>) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)));

  const complete = (t: TaskRow, done: boolean) => {
    const before = { status: t.status, completedAt: t.completedAt };
    patch(t.id, done ? { status: 'done', completedAt: new Date().toISOString() } : { status: 'open', completedAt: null });
    startTransition(async () => {
      const res = await completeTask({ id: t.id, done });
      if (!res.ok) {
        patch(t.id, before);
        toast.error(res.error);
        return;
      }
      if (!done) {
        router.refresh();
        return;
      }
      toast.success(`Done: ${t.title}`, {
        duration: 6000,
        description: res.data.nextId ? 'Next one is scheduled.' : undefined,
        action: {
          label: 'Undo',
          onClick: () => {
            patch(t.id, before);
            startTransition(async () => {
              const undo = await completeTask({ id: t.id, done: false });
              if (!undo.ok) toast.error(undo.error);
              router.refresh();
            });
          },
        },
      });
      router.refresh();
    });
  };

  const snooze = (t: TaskRow, at: Date, label: string) => {
    const prev = t.dueAt;
    patch(t.id, { dueAt: at.toISOString(), status: 'open' });
    startTransition(async () => {
      const res = await snoozeTask({ id: t.id, until: at.toISOString() });
      if (!res.ok) {
        patch(t.id, { dueAt: prev });
        toast.error(res.error);
        return;
      }
      toast(`Snoozed to ${label.toLowerCase()}`, {
        duration: 6000,
        action: prev
          ? {
              label: 'Undo',
              onClick: () =>
                startTransition(async () => {
                  patch(t.id, { dueAt: prev });
                  await snoozeTask({ id: t.id, until: prev });
                  router.refresh();
                }),
            }
          : undefined,
      });
      router.refresh();
    });
  };

  const remove = (t: TaskRow) => {
    setTasks((ts) => ts.filter((x) => x.id !== t.id));
    startTransition(async () => {
      const res = await deleteTask({ id: t.id, deleted: true });
      if (!res.ok) {
        setTasks((ts) => [...ts, t]);
        toast.error(res.error);
        return;
      }
      toast(`Deleted ${t.title}`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: () =>
            startTransition(async () => {
              await deleteTask({ id: t.id, deleted: false });
              router.refresh();
            }),
        },
      });
      router.refresh();
    });
  };

  const groups = now ? groupTasks(tasks, now) : null;
  const presets = now ? duePresets(now) : [];

  return (
    <div className="flex flex-col gap-5" data-testid="task-list">
      {newTask ? (
        <div className="flex justify-end">
          <Button onClick={() => setDialog(newTask)} size="sm">
            <Plus /> New task
          </Button>
        </div>
      ) : null}
      {tasks.length === 0 && compact ? (
        <p className="text-ui text-fg-muted">Nothing open. Enjoy the calm.</p>
      ) : tasks.length === 0 ? (
        <EmptyState title="Nothing to do" description="Tasks you add, callbacks and follow ups show up here." />
      ) : !groups ? (
        <ul className="flex flex-col gap-1">
          {tasks.slice(0, 8).map((t) => (
            <li key={t.id} className="h-12 animate-pulse rounded-md bg-neutral-50 dark:bg-surface-raised" />
          ))}
        </ul>
      ) : (
        GROUP_ORDER.filter((g) => groups[g].length > 0).map((g) => (
          <section key={g} aria-labelledby={`tg-${g}`} data-testid={`task-group-${g}`}>
            <h2 id={`tg-${g}`} className={cn('mb-2 text-ui-sm font-semibold tracking-wide uppercase', g === 'overdue' ? 'text-danger-text' : 'text-fg-muted')}>
              {GROUP_LABEL[g]} <span className="tabular-nums">({groups[g].length})</span>
            </h2>
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
              {groups[g].map((t) => (
                <TaskItem
                  key={t.id}
                  t={t}
                  group={g}
                  compact={compact}
                  showAssignee={showAssignee}
                  presets={presets}
                  onComplete={(d) => complete(t, d)}
                  onSnooze={(at, label) => snooze(t, at, label)}
                  onEdit={() =>
                    setDialog({
                      id: t.id,
                      type: t.type as TaskType,
                      title: t.title,
                      description: t.description,
                      assigneeId: t.assigneeId,
                      leadId: t.leadId,
                      dueAt: t.dueAt,
                      priority: t.priority as TaskDialogValue['priority'],
                      recurrenceRule: t.recurrenceRule,
                    })
                  }
                  onDelete={() => remove(t)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
      <TaskDialog
        open={!!dialog}
        onOpenChange={(o) => !o && setDialog(null)}
        value={dialog ?? undefined}
        assignees={assignees}
        contactName={contactName}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}

function TaskItem({
  t,
  group,
  compact,
  showAssignee,
  presets,
  onComplete,
  onSnooze,
  onEdit,
  onDelete,
}: {
  t: TaskRow;
  group: TaskGroup;
  compact: boolean;
  showAssignee: boolean;
  presets: { key: string; label: string; at: Date }[];
  onComplete: (done: boolean) => void;
  onSnooze: (at: Date, label: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const done = t.status === 'done';
  const overdue = group === 'overdue';
  return (
    <li
      className={cn('flex items-center gap-3 px-3 py-2', overdue && 'bg-danger/5')}
      data-testid="task-row"
      data-task-id={t.id}
      data-overdue={overdue ? 'true' : undefined}
      data-done={done ? 'true' : undefined}
    >
      <input
        type="checkbox"
        className="size-5 shrink-0 cursor-pointer accent-[var(--color-brand-600,#015DA1)]"
        checked={done}
        onChange={(e) => onComplete(e.target.checked)}
        aria-label={done ? `Reopen ${t.title}` : `Complete ${t.title}`}
      />
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-ui font-medium', done ? 'text-fg-muted line-through' : overdue ? 'text-danger-text' : 'text-fg')}>{t.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-caption text-fg-muted">
          <span>{TASK_TYPE_LABEL[t.type as TaskType] ?? t.type}</span>
          {t.dueAt ? (
            <span className={cn(overdue && 'font-medium text-danger-text')}>
              {group === 'today' || group === 'overdue' ? '' : `${formatDate(t.dueAt)}, `}
              {formatTime(t.dueAt)}
            </span>
          ) : null}
          {t.recurrenceRule ? <Repeat className="size-3" aria-label="Repeats" /> : null}
          {t.leadId && !compact ? (
            <Link href={`/app/leads/${t.leadId}`} className="text-primary hover:underline">
              {t.contactName ?? t.leadCode}
            </Link>
          ) : t.contactName && !compact ? (
            <span>{t.contactName}</span>
          ) : null}
          {showAssignee ? <span>{t.assigneeName}</span> : null}
        </p>
      </div>
      {t.priority === 'urgent' || t.priority === 'high' ? <Badge variant={t.priority === 'urgent' ? 'danger' : 'warning'}>{t.priority === 'urgent' ? 'Urgent' : 'High'}</Badge> : null}
      {t.contactPhone && !done ? (
        <Button asChild variant="ghost" size="icon-sm" aria-label={`Call ${t.contactName ?? 'contact'}`}>
          <a href={`tel:${t.contactPhone}`}>
            <Phone />
          </a>
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for ${t.title}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!done ? (
            <>
              <DropdownMenuLabel className="flex items-center gap-2">
                <AlarmClock className="size-4" /> Snooze
              </DropdownMenuLabel>
              {presets.map((p) => (
                <DropdownMenuItem key={p.key} onSelect={() => onSnooze(p.at, p.label)}>
                  {p.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
