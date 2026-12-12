import { Badge } from '@/components/ui/badge';
import { formatDate, formatTime } from '@/lib/format';

const LABEL = { draft: 'Draft', scheduled: 'Scheduled', published: 'Published', archived: 'Archived' } as const;
const VARIANT = { draft: 'neutral', scheduled: 'info', published: 'success', archived: 'warning' } as const;

export type PublishState = keyof typeof LABEL;

export function StatusBadge({ status, scheduledAt }: { status: PublishState; scheduledAt?: string | null }) {
  return (
    <Badge variant={VARIANT[status]} data-testid="status-badge" title={status === 'scheduled' && scheduledAt ? `Goes live ${`${formatDate(scheduledAt)}, ${formatTime(scheduledAt)}`}` : undefined}>
      {LABEL[status]}
    </Badge>
  );
}
