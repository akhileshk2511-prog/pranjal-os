// My day card: today's briefing, server-rendered. Only the "make it now" button is client code.
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { latestBriefing } from '../service';
import { MakeBriefingButton } from './make-briefing-button';

export async function BriefingCard() {
  const session = await requireSession();
  if (!can(session, 'leads', 'view')) return null;
  const b = await latestBriefing(session);
  return (
    <Card className="md:col-span-3" data-testid="briefing-card">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>{b ? b.briefing.headline : 'Your morning briefing'}</CardTitle>
          <CardDescription>
            {b ? (b.provider === 'mock' ? 'Offline AI (test mode), from your leads, tasks and visits.' : 'Written by AI from your leads, tasks and visits.') : 'Sent every morning on WhatsApp. Make today\'s now if you like.'}
          </CardDescription>
        </div>
        <MakeBriefingButton label={b ? 'Refresh' : 'Make my briefing'} />
      </CardHeader>
      {b ? (
        <CardContent className="grid gap-2 text-ui">
          <ul className="grid list-disc gap-1 pl-5" data-testid="briefing-points">
            {b.briefing.points.map((p) => <li key={p}>{p}</li>)}
          </ul>
          <p className="font-medium" data-testid="briefing-focus">Focus: {b.briefing.focus}</p>
        </CardContent>
      ) : null}
    </Card>
  );
}
