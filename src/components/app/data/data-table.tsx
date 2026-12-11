'use client';
// Virtualised list table with search, filter chips, saved views, selection, bulk actions and CSV/XLSX export.
// Data is filtered and sorted in memory (lists up to ~20k rows scroll at 60 fps via TanStack Virtual).
import * as React from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, Bookmark, Check, Download, Filter, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/brand/empty-state';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useListNavigation } from '@/lib/shortcuts/use-list-navigation';
import { cn } from '@/lib/utils';
import { exportCsv, exportXlsx } from './export';
import { deleteView, listSavedViews, saveView } from './saved-views-actions';
import type { BulkAction, DataColumn, FilterDef, FilterValue, SavedViewRow, ViewDefinition } from './types';

export interface DataTableProps<T> {
  /** Saved-views key, e.g. 'listings', 'buildings'. Omit to hide saved views. */
  module?: string;
  rows: T[];
  columns: DataColumn<T>[];
  getRowId: (row: T) => string;
  /** Text searched by the search box (lower-cased internally). */
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  filters?: FilterDef<T>[];
  initialView?: Partial<ViewDefinition>;
  bulkActions?: BulkAction<T>[];
  onOpen?: (row: T) => void;
  /** Highlights the row whose panel is open. */
  activeId?: string | null;
  exportName?: string;
  /** Extra toolbar controls (view switcher, add button ...). */
  toolbar?: React.ReactNode;
  empty?: React.ReactNode;
  rowHeight?: number;
  /** Scroll container height. */
  height?: string;
  /** Called whenever the filtered + sorted rows change (e.g. to sync a map). */
  onFilteredRowsChange?: (rows: T[]) => void;
  rowClassName?: (row: T) => string | undefined;
  ariaLabel?: string;
}

const HIDE: Record<'sm' | 'md' | 'lg', string> = { sm: 'max-sm:hidden', md: 'max-md:hidden', lg: 'max-lg:hidden' };

function isEmptyValue(v: FilterValue | undefined): boolean {
  if (v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.length === 0 || (v.length === 2 && v[0] === null && v[1] === null && typeof v[0] !== 'string');
  return false;
}

function chipText<T>(f: FilterDef<T>, v: FilterValue): string {
  if (f.kind === 'boolean') return `${f.label}: ${v ? 'Yes' : 'No'}`;
  if (f.kind === 'range') {
    const r = v as [number | null, number | null];
    if (f.formatRange) return `${f.label}: ${f.formatRange(r)}`;
    return `${f.label}: ${r[0] ?? 'any'} to ${r[1] ?? 'any'}`;
  }
  const vals = (Array.isArray(v) ? v : [v]) as string[];
  const names = vals.map((x) => f.options?.find((o) => o.value === x)?.label ?? x);
  return `${f.label}: ${names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')}`;
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined || a === '') return 1;
  if (b === null || b === undefined || b === '') return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), 'en-IN', { numeric: true, sensitivity: 'base' });
}

export function DataTable<T>(props: DataTableProps<T>) {
  const {
    module, rows, columns, getRowId, searchText, searchPlaceholder = 'Search', filters = [], initialView, bulkActions = [],
    onOpen, activeId, exportName, toolbar, empty, rowHeight = 52, height = 'calc(100dvh - 260px)', onFilteredRowsChange,
    rowClassName, ariaLabel = 'Records',
  } = props;

  const [q, setQ] = React.useState(initialView?.q ?? '');
  const [values, setValues] = React.useState<Record<string, FilterValue>>(initialView?.filters ?? {});
  const [sort, setSort] = React.useState<{ field: string; dir: 'asc' | 'desc' } | null>(initialView?.sort?.[0] ?? null);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [views, setViews] = React.useState<SavedViewRow[]>([]);
  const [currentView, setCurrentView] = React.useState<string | null>(null);
  const deferredQ = React.useDeferredValue(q);

  React.useEffect(() => {
    if (!module) return;
    let alive = true;
    listSavedViews(module)
      .then((v) => alive && setViews(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [module]);

  const filtered = React.useMemo(() => {
    const needle = deferredQ.trim().toLowerCase();
    const digits = needle.replace(/\D/g, '');
    const active = filters.filter((f) => !isEmptyValue(values[f.id]));
    let out = rows.filter((r) => {
      if (needle && searchText) {
        const hay = searchText(r).toLowerCase();
        if (!hay.includes(needle) && !(digits.length >= 4 && hay.replace(/\D/g, '').includes(digits))) return false;
      }
      return active.every((f) => f.test(r, values[f.id]!));
    });
    if (sort) {
      const col = columns.find((c) => c.id === sort.field);
      if (col) {
        out = [...out].sort((a, b) => compare(col.value(a), col.value(b)) * (sort.dir === 'desc' ? -1 : 1));
      }
    }
    return out;
  }, [rows, deferredQ, values, sort, filters, columns, searchText]);

  React.useEffect(() => {
    onFilteredRowsChange?.(filtered);
  }, [filtered, onFilteredRowsChange]);

  // Drop selections that are no longer present.
  const rowIds = React.useMemo(() => new Set(rows.map(getRowId)), [rows, getRowId]);
  const selectedRows = React.useMemo(() => filtered.filter((r) => selected.has(getRowId(r))), [filtered, selected, getRowId]);
  React.useEffect(() => {
    setSelected((s) => {
      const next = new Set([...s].filter((id) => rowIds.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [rowIds]);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns non-memoisable functions by design
  const virtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 12,
  });

  const toggle = React.useCallback(
    (id: string) =>
      setSelected((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    [],
  );

  const selectable = bulkActions.length > 0;
  const { active, setActive } = useListNavigation({
    count: filtered.length,
    onOpen: (i) => filtered[i] && onOpen?.(filtered[i]!),
    onToggleSelect: selectable ? (i) => filtered[i] && toggle(getRowId(filtered[i]!)) : undefined,
    onEscape: () => setSelected(new Set()),
  });
  React.useEffect(() => {
    if (active >= 0) virtualizer.scrollToIndex(active, { align: 'auto' });
  }, [active, virtualizer]);

  const template = [selectable ? '44px' : null, ...columns.map((c) => c.width ?? 'minmax(120px,1fr)')].filter(Boolean).join(' ');
  const visibleCols = columns;
  const allSelected = filtered.length > 0 && selectedRows.length === filtered.length;

  const applyView = (v: SavedViewRow | null) => {
    setCurrentView(v?.id ?? null);
    setValues(v?.definition.filters ?? {});
    setSort(v?.definition.sort?.[0] ?? null);
    setQ(v?.definition.q ?? '');
  };

  const saveCurrent = async () => {
    if (!module) return;
    const name = window.prompt('Name this view');
    if (!name) return;
    const definition: ViewDefinition = { filters: values, ...(sort ? { sort: [sort] } : {}), ...(q ? { q } : {}) };
    const res = await saveView({ module, name, share: false, definition: definition as never });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setViews(await listSavedViews(module));
    setCurrentView(res.id);
    toast.success(`Saved view "${name}"`);
  };

  const removeView = async (v: SavedViewRow) => {
    await deleteView(v.id);
    setViews((vs) => vs.filter((x) => x.id !== v.id));
    if (currentView === v.id) setCurrentView(null);
  };

  const activeFilters = filters.filter((f) => !isEmptyValue(values[f.id]));
  const exportRows = selectedRows.length ? selectedRows : filtered;

  return (
    <div className="flex flex-col gap-3" data-slot="data-table">
      <div className="flex flex-wrap items-center gap-2" role="search">
        {searchText ? (
          <div className="relative min-w-48 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <Input aria-label={searchPlaceholder} placeholder={searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
          </div>
        ) : null}

        {filters.length ? (
          <AddFilter filters={filters} values={values} onChange={(id, v) =>
              setValues((s) => {
                const next = { ...s };
                if (v === undefined) delete next[id];
                else next[id] = v;
                return next;
              })
            } />
        ) : null}

        {module ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" aria-label="Saved views">
                <Bookmark aria-hidden />
                {views.find((v) => v.id === currentView)?.name ?? 'Views'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-56">
              <DropdownMenuItem onSelect={() => applyView(null)}>
                {currentView === null ? <Check aria-hidden /> : <span className="size-4" />} All records
              </DropdownMenuItem>
              {views.length ? <DropdownMenuSeparator /> : null}
              {views.map((v) => (
                <DropdownMenuItem key={v.id} onSelect={() => applyView(v)} className="justify-between">
                  <span className="flex items-center gap-2">
                    {currentView === v.id ? <Check aria-hidden /> : <span className="size-4" />}
                    {v.name}
                    {v.isShared ? <span className="text-caption text-fg-muted">Team</span> : null}
                  </span>
                  {v.mine ? (
                    <button
                      type="button"
                      aria-label={`Delete view ${v.name}`}
                      className="rounded-xs p-1 text-fg-muted hover:text-danger-text"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void removeView(v);
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  ) : null}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void saveCurrent()}>
                <Plus aria-hidden /> Save current view
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        {exportName ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm">
                <Download aria-hidden /> Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>{exportRows.length} {selectedRows.length ? 'selected' : 'shown'} rows</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => exportCsv(exportRows, columns, exportName)}>CSV</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportXlsx(exportRows, columns, exportName)}>Excel (XLSX)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        <div className="ml-auto flex items-center gap-2">{toolbar}</div>
      </div>

      {activeFilters.length || q ? (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Active filters">
          {activeFilters.map((f) => (
            <span key={f.id} className="inline-flex h-7 items-center gap-1 rounded-full border border-brand-200 bg-brand-50 pr-1 pl-2.5 text-ui-sm text-brand-700 dark:border-border dark:bg-surface-raised dark:text-fg">
              {chipText(f, values[f.id]!)}
              <button
                type="button"
                className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-surface"
                aria-label={`Remove filter ${f.label}`}
                onClick={() =>
                  setValues((s) => {
                    const next = { ...s };
                    delete next[f.id];
                    return next;
                  })
                }
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
          <button type="button" className="px-1.5 text-ui-sm text-fg-muted hover:text-fg" onClick={() => { setValues({}); setQ(''); }}>
            Clear all
          </button>
          <span className="ml-1 text-ui-sm text-fg-muted tabular-nums" aria-live="polite">
            {filtered.length} of {rows.length}
          </span>
        </div>
      ) : null}

      {selectable && selectedRows.length ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-brand-200 bg-brand-50 px-3 py-2 dark:border-border dark:bg-surface-raised" role="toolbar" aria-label="Bulk actions">
          <span className="text-ui font-medium tabular-nums">{selectedRows.length} selected</span>
          {bulkActions.map((b) => (
            <Button key={b.id} size="sm" variant={b.variant ?? 'secondary'} onClick={() => void b.run(selectedRows)}>
              {b.icon}
              {b.label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} className="ml-auto">
            Clear selection
          </Button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        (empty ?? <EmptyState title="Nothing matches" description="Clear the search or remove a filter." />)
      ) : (
        <div className="overflow-hidden rounded-md border border-border bg-surface">
          <div ref={scrollRef} className="overflow-auto" style={{ maxHeight: height }} role="grid" aria-label={ariaLabel} aria-rowcount={filtered.length + 1}>
            <div className="sticky top-0 z-10 grid min-w-fit border-b border-border bg-neutral-50 text-ui-sm font-medium text-fg-muted dark:bg-surface-raised" style={{ gridTemplateColumns: template }} role="row">
              {selectable ? (
                <div className="flex items-center justify-center" role="columnheader">
                  <input
                    type="checkbox"
                    className="size-4"
                    aria-label="Select all shown rows"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(filtered.map(getRowId)))}
                  />
                </div>
              ) : null}
              {visibleCols.map((c) => {
                const sorted = sort?.field === c.id ? sort.dir : null;
                return (
                  <div key={c.id} role="columnheader" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'} className={cn('px-3 py-2.5', c.hideBelow && HIDE[c.hideBelow], c.align === 'right' && 'text-right')}>
                    {c.sortable === false ? (
                      c.header
                    ) : (
                      <button
                        type="button"
                        className={cn('inline-flex items-center gap-1 hover:text-fg', c.align === 'right' && 'flex-row-reverse')}
                        onClick={() => setSort((s) => (s?.field !== c.id ? { field: c.id, dir: 'asc' } : s.dir === 'asc' ? { field: c.id, dir: 'desc' } : null))}
                      >
                        {c.header}
                        {sorted === 'asc' ? <ArrowUp className="size-3" aria-hidden /> : sorted === 'desc' ? <ArrowDown className="size-3" aria-hidden /> : null}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="relative min-w-fit" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((vi) => {
                const row = filtered[vi.index]!;
                const id = getRowId(row);
                const isSel = selected.has(id);
                return (
                  <div
                    key={id}
                    role="row"
                    aria-rowindex={vi.index + 2}
                    aria-selected={selectable ? isSel : undefined}
                    data-active={vi.index === active || id === activeId ? '' : undefined}
                    data-row-id={id}
                    tabIndex={vi.index === active ? 0 : -1}
                    className={cn(
                      'absolute left-0 grid w-full min-w-fit cursor-pointer items-center border-b border-border text-ui transition-colors duration-(--duration-fast) hover:bg-neutral-50 dark:hover:bg-surface-raised',
                      isSel && 'bg-brand-50 dark:bg-brand-800/30',
                      'data-active:bg-brand-50 data-active:shadow-[inset_3px_0_0_var(--color-primary)] dark:data-active:bg-surface-raised',
                      rowClassName?.(row),
                    )}
                    style={{ gridTemplateColumns: template, height: vi.size, transform: `translateY(${vi.start}px)` }}
                    onClick={() => {
                      setActive(vi.index);
                      onOpen?.(row);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onOpen?.(row);
                    }}
                  >
                    {selectable ? (
                      <div className="flex items-center justify-center" role="gridcell" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" className="size-4" aria-label="Select row" checked={isSel} onChange={() => toggle(id)} />
                      </div>
                    ) : null}
                    {visibleCols.map((c) => (
                      <div key={c.id} role="gridcell" className={cn('min-w-0 truncate px-3', c.hideBelow && HIDE[c.hideBelow], c.align === 'right' && 'text-right tabular-nums')}>
                        {c.cell ? c.cell(row) : formatPlain(c.value(row))}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function formatPlain(v: unknown): React.ReactNode {
  if (v === null || v === undefined || v === '') return <span className="text-fg-subtle">None</span>;
  if (v instanceof Date) return v.toLocaleDateString('en-IN');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}

function AddFilter<T>({
  filters, values, onChange,
}: {
  filters: FilterDef<T>[];
  values: Record<string, FilterValue>;
  onChange: (id: string, v: FilterValue | undefined) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<string | null>(null);
  const f = filters.find((x) => x.id === editing);
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm">
          <Filter aria-hidden /> Filter
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        {!f ? (
          <ul className="flex flex-col" aria-label="Filters">
            {filters.map((x) => (
              <li key={x.id}>
                <button type="button" className="flex w-full items-center justify-between rounded-xs px-2 py-1.5 text-left text-ui hover:bg-neutral-50 max-md:min-h-11 dark:hover:bg-surface-raised" onClick={() => setEditing(x.id)}>
                  {x.label}
                  {!isEmptyValue(values[x.id]) ? <span className="size-1.5 rounded-full bg-primary" aria-label="active" /> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <FilterEditor f={f} value={values[f.id]} onBack={() => setEditing(null)} onChange={(v) => onChange(f.id, v)} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function FilterEditor<T>({ f, value, onChange, onBack }: { f: FilterDef<T>; value: FilterValue | undefined; onChange: (v: FilterValue | undefined) => void; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <button type="button" className="self-start px-1 text-ui-sm text-fg-muted hover:text-fg" onClick={onBack}>
        Back to filters
      </button>
      <p className="px-1 text-ui font-medium">{f.label}</p>
      {f.kind === 'boolean' ? (
        <div className="flex gap-2 px-1">
          {[true, false].map((b) => (
            <Button key={String(b)} size="sm" variant={value === b ? 'primary' : 'secondary'} onClick={() => onChange(value === b ? undefined : b)}>
              {b ? 'Yes' : 'No'}
            </Button>
          ))}
        </div>
      ) : f.kind === 'range' ? (
        <RangeEditor value={(value as [number | null, number | null] | undefined) ?? [null, null]} onChange={(v) => onChange(v[0] === null && v[1] === null ? undefined : v)} />
      ) : (
        <ul className="flex max-h-64 flex-col overflow-y-auto">
          {(f.options ?? []).map((o) => {
            const multi = f.kind === 'multi';
            const cur = (multi ? ((value as string[] | undefined) ?? []) : value ? [value as string] : []) as string[];
            const checked = cur.includes(o.value);
            return (
              <li key={o.value}>
                <label className="flex cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-ui hover:bg-neutral-50 max-md:min-h-11 dark:hover:bg-surface-raised">
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={`f-${f.id}`}
                    className="size-4"
                    checked={checked}
                    onChange={() => {
                      if (!multi) onChange(checked ? undefined : o.value);
                      else {
                        const next = checked ? cur.filter((x) => x !== o.value) : [...cur, o.value];
                        onChange(next.length ? next : undefined);
                      }
                    }}
                  />
                  {o.label}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function RangeEditor({ value, onChange }: { value: [number | null, number | null]; onChange: (v: [number | null, number | null]) => void }) {
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  return (
    <div className="flex items-center gap-2 px-1">
      <Input aria-label="Minimum" inputMode="decimal" placeholder="Min" defaultValue={value[0] ?? ''} onChange={(e) => onChange([num(e.target.value), value[1]])} />
      <span className="text-fg-muted">to</span>
      <Input aria-label="Maximum" inputMode="decimal" placeholder="Max" defaultValue={value[1] ?? ''} onChange={(e) => onChange([value[0], num(e.target.value)])} />
    </div>
  );
}
