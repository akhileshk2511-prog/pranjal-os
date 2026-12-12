'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Megaphone, Phone, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCount, formatDate, formatINR } from '@/lib/format';
import { deleteCampaign } from '../actions';
import type { CampaignRow } from '../queries';
import { CAMPAIGN_STATUSES, KIND_LABEL, STATUS_LABEL, type CampaignStatus } from '../schema';

const STATUS_VARIANT: Record<CampaignStatus, 'neutral' | 'success' | 'warning' | 'danger'> = { draft: 'neutral', active: 'success', paused: 'warning', ended: 'danger' };

export function CampaignsList({ rows: initial, canCreate, canDelete }: { rows: CampaignRow[]; canCreate: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initial);
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRows(initial);
  }
  const [q, setQ] = React.useState('');
  const [status, setStatus] = React.useState<'all' | CampaignStatus>('all');

  const shown = rows.filter(
    (r) => (status === 'all' || r.status === status) && (!q || `${r.name} ${r.code} ${r.projectName ?? ''} ${r.localities.join(' ')}`.toLowerCase().includes(q.toLowerCase())),
  );
  const totals = rows.reduce((a, r) => ({ leads: a.leads + r.leads, active: a.active + (r.status === 'active' ? 1 : 0) }), { leads: 0, active: 0 });

  const remove = async (r: CampaignRow) => {
    const before = rows;
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    const res = await deleteCampaign({ id: r.id });
    if (!res.ok) {
      setRows(before);
      toast.error(res.error);
      return;
    }
    toast(`Deleted ${r.name}`, {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          const u = await deleteCampaign({ id: r.id, restore: true });
          if (u.ok) router.refresh();
          else toast.error(u.error);
        },
      },
    });
    router.refresh();
  };

  const newButton = canCreate ? (
    <Button asChild>
      <Link href="/app/campaigns/new"><Plus aria-hidden /> New campaign</Link>
    </Button>
  ) : null;

  return (
    <>
      <PageHeader
        title="Campaigns"
        description={`${formatCount(totals.active)} active, ${formatCount(totals.leads)} leads attributed. Tracking numbers, emails and links tie every lead to its campaign.`}
        actions={newButton}
      />
      <div className="px-4 pb-16 md:px-6">
        {rows.length === 0 ? (
          <EmptyState
            title="No campaigns yet"
            description="Create a campaign for a project or a locality, then give it tracking numbers, emails and links."
            action={newButton ?? undefined}
          />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Input className="max-w-xs" placeholder="Search campaigns" aria-label="Search campaigns" value={q} onChange={(e) => setQ(e.target.value)} />
              <div role="group" aria-label="Status" className="flex flex-wrap gap-1">
                {(['all', ...CAMPAIGN_STATUSES] as const).map((s) => (
                  <Button key={s} size="sm" variant={status === s ? 'subtle' : 'ghost'} aria-pressed={status === s} onClick={() => setStatus(s)}>
                    {s === 'all' ? 'All' : STATUS_LABEL[s]}
                  </Button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <Table data-testid="campaigns-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Leads</TableHead>
                    <TableHead className="text-right">Last 30 days</TableHead>
                    <TableHead className="text-right">Budget</TableHead>
                    <TableHead className="text-right">Cost per lead</TableHead>
                    <TableHead>Tracking</TableHead>
                    <TableHead><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r) => (
                    <TableRow key={r.id} data-testid="campaign-row">
                      <TableCell>
                        <Link href={`/app/campaigns/${r.id}`} className="font-medium text-fg hover:underline">
                          {r.name}
                        </Link>
                        <div className="font-mono text-caption text-fg-muted">{r.code}</div>
                        <div className="text-caption text-fg-muted">
                          {r.projectName ?? r.localities.slice(0, 3).join(', ')}
                          {r.startDate ? ` | from ${formatDate(r.startDate)}` : ''}
                        </div>
                      </TableCell>
                      <TableCell className="text-ui-sm">{KIND_LABEL[r.kind]}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANT[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                        {r.status === 'draft' ? <div className="text-caption text-fg-muted">Step {r.wizardStep} of 6</div> : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatCount(r.leads)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCount(r.leads30d)}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.budgetPaise ? formatINR(r.budgetPaise) : 'Not set'}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.cplPaise ? formatINR(r.cplPaise) : '-'}</TableCell>
                      <TableCell>
                        <span className="flex items-center gap-3 text-ui-sm text-fg-muted">
                          <span className="flex items-center gap-1" title="Tracking numbers"><Phone className="size-3.5" aria-hidden />{r.numbers}</span>
                          <span className="flex items-center gap-1" title="Tracking emails"><Mail className="size-3.5" aria-hidden />{r.emails}</span>
                          <span className="flex items-center gap-1" title="Input channels"><Megaphone className="size-3.5" aria-hidden />{r.channels}</span>
                        </span>
                      </TableCell>
                      <TableCell>
                        {canDelete ? (
                          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`} onClick={() => remove(r)}>
                            <Trash2 aria-hidden />
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                  {shown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="py-8 text-center text-fg-muted">No campaigns match.</TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
