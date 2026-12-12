'use client';
// Ranked matches for a listing (buyers and tenants) or for a requirement (listings), grouped Strong, Good, Fair,
// with plain reasons as chips. Bulk "Share" sends tracked links (WhatsApp, email or SMS), one message per lead.
import * as React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/brand/empty-state';
import { formatBhk, formatINRCompact, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { getMatches, setMatchStatus } from '../actions';
import { shareMatches } from '@/modules/shares/actions';
import { ShareDialog } from '@/modules/shares/components/share-dialog';
import type { ShareChannel } from '@/modules/shares/types';
import type { MatchRow } from '../queries';

type Props =
  | { listingId: string; requirementId?: never; className?: string }
  | { requirementId: string; listingId?: never; className?: string };

const BANDS = [
  { key: 'strong', label: 'Strong', tone: 'success' },
  { key: 'good', label: 'Good', tone: 'brand' },
  { key: 'fair', label: 'Fair', tone: 'neutral' },
] as const;

export const matchesKey = (p: { listingId?: string; requirementId?: string }) =>
  ['matches', p.listingId ? 'listing' : 'requirement', p.listingId ?? p.requirementId] as const;

async function fetchMatches(p: { listingId?: string; requirementId?: string; refresh?: boolean }) {
  const res = await getMatches(p.listingId ? { listingId: p.listingId, refresh: p.refresh } : { requirementId: p.requirementId!, refresh: p.refresh });
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

export function MatchesPanel(props: Props) {
  const subject = props.listingId ? { listingId: props.listingId } : { requirementId: props.requirementId! };
  const side: 'listing' | 'requirement' = props.listingId ? 'listing' : 'requirement';
  const qc = useQueryClient();
  const key = matchesKey(subject);
  const q = useQuery({ queryKey: key, queryFn: () => fetchMatches(subject), staleTime: 30_000 });
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  const refresh = useMutation({
    mutationFn: () => fetchMatches({ ...subject, refresh: true }),
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      toast.success(`Matches updated`, { description: data.ms != null ? `Recomputed in ${Math.round(data.ms)} ms` : undefined });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const dismiss = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await setMatchStatus({ ids, status: 'dismissed' });
      if (!res.ok) throw new Error(res.error);
      return ids;
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<{ rows: MatchRow[]; ms: number | null }>(key);
      if (prev) qc.setQueryData(key, { ...prev, rows: prev.rows.filter((r) => !ids.includes(r.id)) });
      setSelected(new Set());
      return { prev };
    },
    onError: (e, _ids, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error((e as Error).message);
    },
    onSuccess: (ids) =>
      toast(`${ids.length === 1 ? 'Match' : `${ids.length} matches`} hidden`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            await setMatchStatus({ ids, status: 'new' });
            void qc.invalidateQueries({ queryKey: key });
          },
        },
      }),
  });

  const [shareOpen, setShareOpen] = React.useState(false);
  const share = useMutation({
    mutationFn: async (v: { ids: string[]; channel: ShareChannel; message?: string }) => {
      const res = await shareMatches({ matchIds: v.ids, channel: v.channel, message: v.message });
      if (!res.ok) throw new Error(res.error);
      return res.data;
    },
    onSuccess: (r) => {
      setSelected(new Set());
      setShareOpen(false);
      void qc.invalidateQueries({ queryKey: key });
      const parts = [`${r.links} link${r.links === 1 ? '' : 's'} in ${r.sent} message${r.sent === 1 ? '' : 's'}`];
      if (r.skipped.length) parts.push(`${r.skipped.length} skipped: ${r.skipped.map((s) => s.reason).join(', ')}`);
      if (r.failed) parts.push(`${r.failed} not delivered`);
      (r.sent ? toast.success : toast.warning)(r.sent ? 'Shared' : 'Nothing was sent', { description: parts.join('. ') });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const rows = q.data?.rows ?? [];
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <section aria-label="Matches" className={cn('flex flex-col gap-4', props.className)}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-h4 font-semibold text-fg">
          {side === 'listing' ? 'Matching buyers and tenants' : 'Matching listings'}
        </h3>
        {q.data ? (
          <div className="flex gap-1.5" aria-label="Match counts">
            {BANDS.map((b) => (
              <Badge key={b.key} variant={b.tone}>
                {rows.filter((r) => r.band === b.key).length} {b.label}
              </Badge>
            ))}
          </div>
        ) : null}
        <div className="ml-auto flex gap-2">
          {selected.size > 0 ? (
            <>
              <Button size="sm" onClick={() => setShareOpen(true)} disabled={share.isPending}>
                <Send aria-hidden /> Share {selected.size}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => dismiss.mutate([...selected])}>
                <X aria-hidden /> Hide
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => refresh.mutate()} disabled={refresh.isPending} aria-label="Recompute matches">
            <RefreshCw aria-hidden className={cn(refresh.isPending && 'animate-spin motion-reduce:animate-none')} /> Refresh
          </Button>
        </div>
      </header>

      {q.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : q.isError ? (
        <EmptyState title="Matches could not load" description={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>Try again</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No matches yet"
          description={
            side === 'listing'
              ? 'No open buyer or tenant requirement fits this listing. New requirements are matched automatically.'
              : 'No available listing fits this requirement. New listings are matched automatically.'
          }
        />
      ) : (
        BANDS.map((b) => {
          const group = rows.filter((r) => r.band === b.key);
          if (!group.length) return null;
          return (
            <div key={b.key} className="flex flex-col gap-2" data-band={b.key}>
              <h4 className="text-caption font-semibold uppercase tracking-wide text-fg-muted">
                {b.label} ({group.length})
              </h4>
              <ul className="flex flex-col gap-2" role="list">
                {group.map((m) => (
                  <MatchItem key={m.id} m={m} side={side} checked={selected.has(m.id)} onCheck={() => toggle(m.id)} />
                ))}
              </ul>
            </div>
          );
        })
      )}
      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        title={`Share ${selected.size} match${selected.size === 1 ? '' : 'es'}`}
        description={side === 'listing' ? 'Each buyer or tenant gets their own message with a tracked link.' : 'One message with a tracked link per listing.'}
        pending={share.isPending}
        onShare={(v) => share.mutate({ ids: [...selected], ...v })}
      />
      {q.data && rows[0] ? (
        <p className="text-caption text-fg-muted">Updated {formatRelative(rows[0].computedAt)}</p>
      ) : null}
    </section>
  );
}

function MatchItem({ m, side, checked, onCheck }: { m: MatchRow; side: 'listing' | 'requirement'; checked: boolean; onCheck: () => void }) {
  const id = `match-${m.id}`;
  return (
    <li
      data-testid="match-row"
      className={cn(
        'flex gap-3 rounded-lg border border-border bg-surface p-3 transition-colors',
        checked && 'border-primary bg-brand-50 dark:bg-brand-900/30',
      )}
    >
      <Checkbox id={id} checked={checked} onCheckedChange={onCheck} aria-label={`Select ${side === 'listing' ? m.contactName : m.listingTitle}`} className="mt-1" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {side === 'listing' ? (
            <>
              <Link href={`/app/leads/${m.leadCode}`} className="font-medium text-fg hover:underline">
                {m.contactName}
              </Link>
              <span className="text-caption text-fg-muted tabular-nums">{m.leadCode}</span>
              <span className="text-caption text-fg-muted">{m.leadOwnerName ? `Owner: ${m.leadOwnerName}` : 'No owner yet'}</span>
            </>
          ) : (
            <>
              <Link href={`/app/listings/${m.listingCode}`} className="font-medium text-fg hover:underline">
                {m.listingTitle}
              </Link>
              <span className="text-caption text-fg-muted tabular-nums">{m.listingCode}</span>
              <span className="text-caption text-fg-muted">
                {[
                  m.listingRentPaise != null ? `${formatINRCompact(m.listingRentPaise)}/month` : m.listingPricePaise != null ? formatINRCompact(m.listingPricePaise) : null,
                  m.listingBhk != null ? formatBhk(m.listingBhk) : null,
                  m.listingCarpetSqft != null ? `${Math.round(m.listingCarpetSqft)} sq ft` : null,
                  m.microMarketName,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </>
          )}
          {m.status === 'shared' ? <Badge variant="info">Shared</Badge> : null}
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Reasons">
          {m.reasons.map((r) => (
            <li key={r.code + r.label}>
              <Badge variant={r.kind === 'minus' ? 'warning' : 'success'}>{r.label}</Badge>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="font-display text-h4 font-semibold tabular-nums text-fg" aria-label={`Score ${m.score} out of 100`}>
          {m.score}
        </span>
      </div>
    </li>
  );
}
