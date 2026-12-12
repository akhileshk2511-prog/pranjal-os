import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatINR } from '@/lib/format';
import { KIND_LABEL, STATUS_LABEL, type InspectionStatus } from '../service';
import type { InspectionRow } from '../types';

const tone: Record<InspectionStatus, 'neutral' | 'info' | 'success' | 'brand'> = { scheduled: 'neutral', in_progress: 'info', completed: 'brand', signed: 'success' };

export function InspectionsList({ rows }: { rows: InspectionRow[] }) {
  if (!rows.length) return <p className="rounded-md border border-dashed border-border p-8 text-center text-ui text-fg-muted">No inspections here yet.</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="inspection-list">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/app/inspections/${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-neutral-50" data-testid="inspection-row">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-fg">{KIND_LABEL[r.kind]}</span>
                <Badge variant={tone[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                {r.leaseCode ? <span className="text-ui-sm text-fg-muted">{r.leaseCode}</span> : null}
              </div>
              <div className="truncate text-ui-sm text-fg-muted">{r.property}</div>
            </div>
            <div className="text-right text-ui-sm text-fg-muted">
              <div>{r.completedAt ? `Done ${formatDate(r.completedAt)}` : r.scheduledAt ? `Due ${formatDate(r.scheduledAt)}` : 'Not scheduled'}</div>
              <div>
                <span className="tnum">{r.flagged}</span> of <span className="tnum">{r.items}</span> flagged
                {r.damagesPaise ? <span className="ml-2 text-danger-text">{formatINR(r.damagesPaise)} damages</span> : null}
              </div>
              {r.inspector ? <div>{r.inspector}</div> : null}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
