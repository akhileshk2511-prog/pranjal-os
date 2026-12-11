// Server components: MyDayWidget for /app, LeadTasks for the lead record Tasks tab (C2). Wrap each in Suspense.
import Link from 'next/link';
import { cache } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireSession } from '@/lib/auth';
import { assignableUsers, myDaySummary, tasksForLead } from '../queries';
import { TaskList } from './task-list';

/** One summary query per request, shared by the widget and the stat tile. */
const summary = cache(async () => myDaySummary(await requireSession()));

export async function MyDayWidget() {
  const s = await summary();
  const open = s.overdue + s.today;
  return (
    <Card data-testid="my-day-widget">
      <CardHeader>
        <CardTitle>My tasks</CardTitle>
        <CardDescription>
          {open === 0 ? 'Nothing due today.' : `${s.today} due today${s.overdue ? `, ${s.overdue} overdue` : ''}.`}
          {s.doneToday ? ` ${s.doneToday} done so far.` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <TaskList tasks={s.next} compact />
        <Link href="/app/tasks" className="text-ui text-primary underline-offset-4 hover:underline">
          All tasks{s.tomorrow ? ` (${s.tomorrow} tomorrow)` : ''}
        </Link>
      </CardContent>
    </Card>
  );
}

export async function LeadTasks({ leadId, contactId, contactName }: { leadId: string; contactId?: string | null; contactName?: string | null }) {
  const session = await requireSession();
  const [tasks, assignees] = await Promise.all([tasksForLead(session, leadId), assignableUsers(session)]);
  return <TaskList tasks={tasks} assignees={assignees} showAssignee newTask={{ leadId, contactId }} contactName={contactName} compact />;
}

/** Count for the "Tasks due" stat tile: due today plus overdue. */
export async function tasksDueValue(): Promise<number> {
  const s = await summary();
  return s.today + s.overdue;
}
