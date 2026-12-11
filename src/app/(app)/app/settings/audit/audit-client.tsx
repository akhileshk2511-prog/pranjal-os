'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Download, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { exportAuditCsv, listAudit, type AuditActionKey, type AuditFacets, type AuditFilter, type AuditRow } from '@/modules/admin/audit';

const PAGE = 500;
const ROW_H = 44;

const timeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const fullFmt = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeStyle: 'medium', timeZone: 'Asia/Kolkata' });

function actionLabel(a: string): string {
  return a.charAt(0).toUpperCase() + a.slice(1).replace(/_/g, ' ');
}
function entityLabel(t: string): string {
  return t.replace(/_/g, ' ');
}

const ACTION_VARIANT: Partial<Record<AuditActionKey, 'success' | 'danger' | 'warning' | 'info' | 'brand' | 'accent'>> = {
  create: 'success',
  delete: 'danger',
  permission_change: 'warning',
  export: 'accent',
  login: 'info',
  logout: 'info',
  update: 'brand',
};

type Filters = Omit<AuditFilter, 'before' | 'limit'>;

const features = tableFeatures({});
const col = createColumnHelper<typeof features, AuditRow>();

export function AuditViewer({ initialRows, facets, canExport }: { initialRows: AuditRow[]; facets: AuditFacets; canExport: boolean }) {
  const [rows, setRows] = useState(initialRows);
  const [filters, setFilters] = useState<Filters>({});
  const [entityIdDraft, setEntityIdDraft] = useState('');
  const [hasMore, setHasMore] = useState(initialRows.length >= PAGE);
  const [selected, setSelected] = useState<AuditRow | null>(null);
  const [loading, start] = useTransition();
  const [exporting, startExport] = useTransition();
  const first = useRef(true);
  const userName = useMemo(() => new Map(facets.users.map((u) => [u.id, u.name])), [facets.users]);

  // Refetch on filter change (skip first render: server already sent page one).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    start(async () => {
      try {
        const next = await listAudit({ ...filters, limit: PAGE });
        setRows(next);
        setHasMore(next.length >= PAGE);
      } catch {
        toast.error('Could not load the audit log');
      }
    });
  }, [filters]);

  function loadMore() {
    const last = rows.at(-1);
    if (!last || loading || !hasMore) return;
    start(async () => {
      const next = await listAudit({ ...filters, before: last.createdAt, limit: PAGE });
      setRows((r) => [...r, ...next]);
      setHasMore(next.length >= PAGE);
    });
  }

  function setFilter<K extends keyof Filters>(k: K, v: Filters[K] | undefined) {
    setFilters((f) => {
      const next = { ...f };
      if (v === undefined || v === '') delete next[k];
      else next[k] = v;
      return next;
    });
  }

  function exportCsv() {
    startExport(async () => {
      const res = await exportAuditCsv({ ...filters, limit: 5000 });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const blob = new Blob(['﻿', res.data.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${res.data.rows} rows`);
    });
  }

  const columns = useMemo(
    () => col.columns([
      col.accessor('createdAt', { header: 'When', cell: (c) => <span className="tabular-nums">{timeFmt.format(new Date(c.getValue()))}</span> }),
      col.accessor((r) => r.actorName ?? (r.actorType === 'user' ? 'Unknown user' : actionLabel(r.actorType)), { id: 'actor', header: 'Who' }),
      col.accessor('action', {
        header: 'Action',
        cell: (c) => <Badge variant={ACTION_VARIANT[c.getValue()] ?? 'neutral'}>{actionLabel(c.getValue())}</Badge>,
      }),
      col.accessor('entityType', { header: 'Record', cell: (c) => <span className="capitalize">{entityLabel(c.getValue())}</span> }),
      col.accessor('summary', {
        header: 'Summary',
        cell: (c) => <span className="truncate">{c.getValue() ?? (c.row.original.changes ? `${Object.keys(c.row.original.changes).length} fields changed` : '')}</span>,
      }),
    ]),
    [],
  );

  const table = useTable({ features, columns, data: rows });
  const parentRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- virtualizer is the documented exception; the row list re-renders on scroll
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => ROW_H, overscan: 12 });
  const items = virt.getVirtualItems();

  useEffect(() => {
    const last = items.at(-1);
    if (last && last.index >= rows.length - 20) loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMore reads current state
  }, [items.at(-1)?.index, rows.length]);

  const chips: { key: keyof Filters; label: string }[] = [];
  if (filters.actorId) chips.push({ key: 'actorId', label: `User: ${userName.get(filters.actorId) ?? 'unknown'}` });
  if (filters.action) chips.push({ key: 'action', label: `Action: ${actionLabel(filters.action)}` });
  if (filters.entityType) chips.push({ key: 'entityType', label: `Record: ${entityLabel(filters.entityType)}` });
  if (filters.from) chips.push({ key: 'from', label: `From ${filters.from}` });
  if (filters.to) chips.push({ key: 'to', label: `To ${filters.to}` });
  if (filters.entityId) chips.push({ key: 'entityId', label: `Id starts ${filters.entityId}` });

  const filterSelect = 'h-8 rounded-full border border-border bg-surface px-3 text-small text-fg focus-visible:outline-2 focus-visible:outline-ring max-md:h-11';
  const grid = 'grid grid-cols-[150px_170px_150px_150px_minmax(240px,1fr)]';

  return (
    <div className="px-4 pb-10 md:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <select aria-label="Filter by user" className={filterSelect} value={filters.actorId ?? ''} onChange={(e) => setFilter('actorId', e.target.value || undefined)}>
          <option value="">Any user</option>
          {facets.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select aria-label="Filter by action" className={filterSelect} value={filters.action ?? ''} onChange={(e) => setFilter('action', (e.target.value || undefined) as AuditActionKey | undefined)}>
          <option value="">Any action</option>
          {facets.actions.map((a) => (
            <option key={a} value={a}>
              {actionLabel(a)}
            </option>
          ))}
        </select>
        <select aria-label="Filter by record type" className={filterSelect} value={filters.entityType ?? ''} onChange={(e) => setFilter('entityType', e.target.value || undefined)}>
          <option value="">Any record</option>
          {facets.entityTypes.map((t) => (
            <option key={t} value={t}>
              {entityLabel(t)}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-small text-fg-muted">
          From
          <input type="date" aria-label="From date" className={filterSelect} value={filters.from ?? ''} onChange={(e) => setFilter('from', e.target.value || undefined)} />
        </label>
        <label className="flex items-center gap-1 text-small text-fg-muted">
          To
          <input type="date" aria-label="To date" className={filterSelect} value={filters.to ?? ''} onChange={(e) => setFilter('to', e.target.value || undefined)} />
        </label>
        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault();
            setFilter('entityId', entityIdDraft.trim() || undefined);
          }}
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-fg-muted" aria-hidden />
          <Input aria-label="Record id" placeholder="Record id" value={entityIdDraft} onChange={(e) => setEntityIdDraft(e.target.value)} className="h-8 w-44 rounded-full pl-7 text-small" />
        </form>
        <div className="ml-auto flex items-center gap-2">
          {loading ? <span className="text-small text-fg-muted">Loading...</span> : null}
          <span className="text-small text-fg-muted tabular-nums">
            {rows.length.toLocaleString('en-IN')}
            {hasMore ? '+' : ''} rows
          </span>
          {canExport ? (
            <Button variant="secondary" size="sm" onClick={exportCsv} disabled={exporting}>
              <Download aria-hidden /> {exporting ? 'Exporting...' : 'Export CSV'}
            </Button>
          ) : null}
        </div>
      </div>

      {chips.length > 0 ? (
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Active filters">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                if (c.key === 'entityId') setEntityIdDraft('');
                setFilter(c.key, undefined);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-small text-brand-700 hover:bg-brand-100 dark:bg-surface-raised dark:text-fg max-md:min-h-11"
            >
              {c.label} <X className="size-3.5" aria-label="Remove filter" />
            </button>
          ))}
          <button type="button" className="text-small text-fg-muted underline-offset-4 hover:underline" onClick={() => { setFilters({}); setEntityIdDraft(''); }}>
            Clear all
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <div className="min-w-[860px]" role="table" aria-label="Audit log" aria-rowcount={rows.length}>
          <div role="rowgroup" className="border-b border-border bg-neutral-50 dark:bg-surface-raised">
            {table.getHeaderGroups().map((hg) => (
              <div key={hg.id} role="row" className={cn(grid, 'text-small font-medium text-fg-muted')}>
                {hg.headers.map((h) => (
                  <div key={h.id} role="columnheader" className="px-3 py-2">
                    <table.FlexRender header={h} />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div ref={parentRef} role="rowgroup" className="relative h-[calc(100dvh-280px)] min-h-80 overflow-y-auto">
            {rows.length === 0 ? (
              <p className="p-6 text-center text-ui text-fg-muted">No audit entries match these filters.</p>
            ) : (
              <div style={{ height: virt.getTotalSize() }} className="relative">
                {items.map((vi) => {
                  const row = table.getRowModel().rows[vi.index]!;
                  return (
                    <div
                      key={row.id}
                      role="row"
                      aria-rowindex={vi.index + 1}
                      tabIndex={0}
                      data-testid="audit-row"
                      onClick={() => setSelected(row.original)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelected(row.original);
                        }
                      }}
                      className={cn(
                        grid,
                        'absolute inset-x-0 cursor-pointer items-center border-b border-border text-ui hover:bg-brand-50/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring dark:hover:bg-surface-raised',
                        selected?.id === row.original.id && 'bg-brand-50 dark:bg-surface-raised',
                      )}
                      style={{ top: vi.start, height: ROW_H }}
                    >
                      {row.getAllCells().map((cell) => (
                        <div key={cell.id} role="cell" className="flex min-w-0 items-center px-3 text-fg">
                          <table.FlexRender cell={cell} />
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <Sheet open={selected !== null} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selected ? <AuditDetail row={selected} /> : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'empty';
  if (typeof v === 'string') return v;
  return JSON.stringify(v, null, 2);
}

function AuditDetail({ row }: { row: AuditRow }) {
  const changes = Object.entries(row.changes ?? {});
  return (
    <>
      <SheetHeader className="p-6 pb-0">
        <SheetTitle className="flex items-center gap-2">
          <Badge variant={ACTION_VARIANT[row.action] ?? 'neutral'}>{actionLabel(row.action)}</Badge>
          <span className="capitalize">{entityLabel(row.entityType)}</span>
        </SheetTitle>
        <SheetDescription>{row.summary ?? 'No summary'}</SheetDescription>
      </SheetHeader>
      <div className="space-y-6 px-6 pb-8">
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-small">
          <dt className="text-fg-muted">When</dt>
          <dd className="text-fg">{fullFmt.format(new Date(row.createdAt))}</dd>
          <dt className="text-fg-muted">Who</dt>
          <dd className="text-fg">{row.actorName ?? row.actorType}</dd>
          <dt className="text-fg-muted">Record id</dt>
          <dd className="font-mono break-all text-fg">{row.entityId ?? 'none'}</dd>
          <dt className="text-fg-muted">IP</dt>
          <dd className="text-fg">{row.ip ?? 'unknown'}</dd>
          <dt className="text-fg-muted">Device</dt>
          <dd className="break-words text-fg">{row.userAgent ?? 'unknown'}</dd>
        </dl>

        <section aria-label="Changes">
          <h3 className="mb-2 font-display text-ui font-semibold text-fg">Changes</h3>
          {changes.length === 0 ? (
            <p className="text-small text-fg-muted">No field changes recorded.</p>
          ) : (
            <table className="w-full border-collapse text-small">
              <thead>
                <tr className="text-left text-fg-muted">
                  <th className="py-1 pr-2 font-medium">Field</th>
                  <th className="py-1 pr-2 font-medium">Before</th>
                  <th className="py-1 font-medium">After</th>
                </tr>
              </thead>
              <tbody>
                {changes.map(([k, { from, to }]) => (
                  <tr key={k} className="border-t border-border align-top">
                    <td className="py-1.5 pr-2 font-mono text-fg">{k}</td>
                    <td className="py-1.5 pr-2">
                      <pre className="rounded-xs bg-danger/10 px-1.5 py-0.5 font-mono whitespace-pre-wrap text-danger-text">{show(from)}</pre>
                    </td>
                    <td className="py-1.5">
                      <pre className="rounded-xs bg-success/10 px-1.5 py-0.5 font-mono whitespace-pre-wrap text-success-text">{show(to)}</pre>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {row.meta ? (
          <section aria-label="Details">
            <h3 className="mb-2 font-display text-ui font-semibold text-fg">Details</h3>
            <pre className="overflow-x-auto rounded-xs bg-neutral-50 p-3 font-mono text-small text-fg dark:bg-surface-raised">{JSON.stringify(row.meta, null, 2)}</pre>
          </section>
        ) : null}
      </div>
    </>
  );
}
