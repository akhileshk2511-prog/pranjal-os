'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table';
import { ArrowDownUp, Copy, Plus, Search, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Avatar, AvatarFallback, initials } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import { createUser, setUserActive, updateUser } from '@/modules/admin/users-actions';
import type { UserFormOptions, UserRow } from '@/modules/admin/users-queries';
import { AVAILABILITY_LABELS, LANGUAGES } from '@/modules/admin/users-schema';

type Draft = {
  id?: string;
  fullName: string;
  email: string;
  phone: string;
  title: string;
  roleId: string;
  branchId: string;
  managerId: string;
  languages: string[];
  territoryIds: string[];
  teamIds: string[];
  isActive: boolean;
};

const features = tableFeatures({});
const col = createColumnHelper<typeof features, UserRow>();

function matches(r: UserRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  return [r.fullName, r.email, r.title ?? ''].some((v) => v.toLowerCase().includes(q)) || (digits.length >= 3 && (r.phone ?? '').includes(digits));
}

type SortKey = 'fullName' | 'roleName' | 'teams' | 'branchName' | 'availability' | 'lastSeenAt';

const AVAIL_DOT: Record<UserRow['availability'], string> = { available: 'bg-success', away: 'bg-warning', on_leave: 'bg-neutral-400', offline: 'bg-neutral-300' };

export function UsersClient({
  rows: initial, options, canEdit, canCreate, selfId,
}: { rows: UserRow[]; options: UserFormOptions; canEdit: boolean; canCreate: boolean; selfId: string }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initial);
  // Server data wins after router.refresh(): reset local (optimistic) state when the prop changes.
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRows(initial);
  }
  const [q, setQ] = React.useState('');
  const [role, setRole] = React.useState('');
  const [team, setTeam] = React.useState('');
  const [branch, setBranch] = React.useState('');
  const [showInactive, setShowInactive] = React.useState(false);
  const [sort, setSort] = React.useState<{ key: SortKey; desc: boolean }>({ key: 'fullName', desc: false });
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [created, setCreated] = React.useState<{ name: string; email: string; password: string } | null>(null);
  const [pending, startTransition] = React.useTransition();

  const teamName = React.useMemo(() => new Map(options.teams.map((t) => [t.id, t.name])), [options.teams]);

  const teamsLabel = React.useCallback((r: UserRow) => r.teamIds.map((t) => teamName.get(t) ?? '').filter(Boolean).join(', '), [teamName]);

  const data = React.useMemo(() => {
    const out = rows.filter(
      (r) =>
        (showInactive || r.isActive) &&
        (!role || r.roleId === role) &&
        (!team || r.teamIds.includes(team)) &&
        (!branch || r.branchId === branch) &&
        matches(r, q),
    );
    const val = (r: UserRow): string => (sort.key === 'teams' ? teamsLabel(r) : String(r[sort.key] ?? ''));
    out.sort((a, b) => val(a).localeCompare(val(b)) * (sort.desc ? -1 : 1));
    return out;
  }, [rows, role, team, branch, showInactive, q, sort, teamsLabel]);

  const columns = React.useMemo(
    () => col.columns([
      col.accessor('fullName', {
        header: 'Name',
        cell: (c) => {
          const r = c.row.original;
          return (
            <span className="flex items-center gap-2.5">
              <Avatar className="size-8"><AvatarFallback>{initials(r.fullName)}</AvatarFallback></Avatar>
              <span className="min-w-0">
                <span className="block truncate font-medium text-fg">
                  {r.fullName}
                  {r.id === selfId ? <span className="ml-1.5 text-ui-sm font-normal text-fg-muted">(you)</span> : null}
                </span>
                <span className="block truncate text-ui-sm text-fg-muted">{r.email}</span>
              </span>
            </span>
          );
        },
      }),
      col.accessor('roleName', { header: 'Role', cell: (c) => <Badge variant="brand">{c.getValue()}</Badge> }),
      col.accessor((r) => teamsLabel(r), {
        id: 'teams',
        header: 'Teams',
        cell: (c) => <span className="text-fg-muted">{c.getValue() || 'None'}</span>,
      }),
      col.accessor('branchName', { header: 'Branch', cell: (c) => <span className="text-fg-muted">{c.getValue() ?? 'None'}</span> }),
      col.accessor('availability', {
        header: 'Availability',
        cell: (c) => {
          const r = c.row.original;
          if (!r.isActive) return <Badge variant="danger">Deactivated</Badge>;
          return (
            <span className="flex items-center gap-1.5">
              <span className={cn('size-2 rounded-full', AVAIL_DOT[r.availability])} aria-hidden />
              {AVAILABILITY_LABELS[r.availability]}
            </span>
          );
        },
      }),
      col.accessor('lastSeenAt', {
        header: 'Last seen',
        cell: (c) => <span className="text-fg-muted tabular-nums">{c.getValue() ? formatRelative(c.getValue()!) : 'Never'}</span>,
      }),
    ]),
    [selfId, teamsLabel],
  );

  const table = useTable({ features, columns, data });
  const toggleSort = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : false }));

  const openCreate = () => {
    setErrors({});
    setDraft({ fullName: '', email: '', phone: '', title: '', roleId: options.roles.find((r) => r.key === 'agent')?.id ?? '', branchId: options.branches[0]?.id ?? '', managerId: '', languages: ['en'], territoryIds: [], teamIds: [], isActive: true });
  };
  const openEdit = (r: UserRow) => {
    setErrors({});
    setDraft({
      id: r.id, fullName: r.fullName, email: r.email, phone: r.phone ?? '', title: r.title ?? '', roleId: r.roleId, branchId: r.branchId ?? '',
      managerId: r.managerId ?? '', languages: r.languages, territoryIds: r.territoryIds, teamIds: r.teamIds, isActive: r.isActive,
    });
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const payload = { ...draft, branchId: draft.branchId || null, managerId: draft.managerId || null };
    startTransition(async () => {
      if (draft.id) {
        const res = await updateUser({ ...payload, id: draft.id });
        if (!res.ok) {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.error);
          return;
        }
        toast.success(`Saved ${draft.fullName}`);
      } else {
        const res = await createUser(payload);
        if (!res.ok) {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.error);
          return;
        }
        if (res.data.tempPassword) setCreated({ name: draft.fullName, email: draft.email, password: res.data.tempPassword });
        else toast.success(`Added ${draft.fullName}`);
      }
      setDraft(null);
      router.refresh();
    });
  };

  const deactivate = (r: UserRow) => {
    const before = rows;
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, isActive: false } : x)));
    setDraft(null);
    startTransition(async () => {
      const res = await setUserActive({ id: r.id, isActive: false });
      if (!res.ok) {
        setRows(before);
        toast.error(res.error);
        return;
      }
      toast(`Deactivated ${r.fullName}`, {
        description: 'They are signed out everywhere.',
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            const undo = await setUserActive({ id: r.id, isActive: true });
            if (undo.ok) router.refresh();
            else toast.error(undo.error);
          },
        },
      });
      router.refresh();
    });
  };

  const current = draft?.id ? rows.find((r) => r.id === draft.id) : undefined;
  const editable = draft?.id ? canEdit : canCreate;

  return (
    <>
      <BackToSettings />
      <PageHeader
        title="People"
        description={`${rows.filter((r) => r.isActive).length} active people. Roles control what each person can see and do.`}
        actions={canCreate ? <Button onClick={openCreate}><Plus aria-hidden /> Add person</Button> : null}
      />
      <SettingsBody className="max-w-7xl">
        {!canEdit ? <ReadOnlyNote /> : null}
        <div className="mb-3 flex flex-wrap items-center gap-2" role="search">
          <div className="relative min-w-56 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <Input aria-label="Search people" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} className="pl-8" />
          </div>
          <NativeSelect aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} className="w-auto">
            <option value="">All roles</option>
            {options.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Filter by team" value={team} onChange={(e) => setTeam(e.target.value)} className="w-auto">
            <option value="">All teams</option>
            {options.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Filter by branch" value={branch} onChange={(e) => setBranch(e.target.value)} className="w-auto">
            <option value="">All branches</option>
            {options.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </NativeSelect>
          <label className="flex items-center gap-2 text-ui-sm text-fg-muted">
            <input type="checkbox" className="size-4" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
            Show deactivated
          </label>
        </div>

        {table.getRowModel().rows.length === 0 ? (
          <EmptyState title="No one matches these filters" description="Clear the search or pick another role, team or branch." />
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-surface">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((h) => (
                      <TableHead key={h.id} className={cn(['teams', 'branchName', 'lastSeenAt'].includes(h.id) && 'max-lg:hidden')}>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 hover:text-fg"
                          aria-sort={sort.key === h.id ? (sort.desc ? 'descending' : 'ascending') : undefined}
                          onClick={() => toggleSort(h.id as SortKey)}
                        >
                          <table.FlexRender header={h} />
                          <ArrowDownUp className={cn('size-3', sort.key === h.id ? 'opacity-100' : 'opacity-40')} aria-hidden />
                        </button>
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    tabIndex={0}
                    className={cn('cursor-pointer', !row.original.isActive && 'opacity-60')}
                    onClick={() => openEdit(row.original)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') openEdit(row.original);
                    }}
                  >
                    {row.getAllCells().map((c) => (
                      <TableCell key={c.id} className={cn(['teams', 'branchName', 'lastSeenAt'].includes(c.column.id) && 'max-lg:hidden')}>
                        <table.FlexRender cell={c} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SettingsBody>

      <Sheet open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{draft?.id ? draft.fullName || 'Edit person' : 'Add person'}</SheetTitle>
            <SheetDescription>
              {draft?.id ? 'Changes apply the next time they load a page.' : 'They get a temporary password and choose their own after first sign in.'}
            </SheetDescription>
          </SheetHeader>
          {draft ? (
            <form onSubmit={save} className="flex flex-col gap-4 px-4 pb-6" noValidate>
              <fieldset disabled={!editable || pending} className="contents">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field id="u-name" label="Full name" error={errors.fullName}>
                    <Input id="u-name" autoFocus value={draft.fullName} onChange={(e) => setDraft({ ...draft, fullName: e.target.value })} aria-invalid={!!errors.fullName} />
                  </Field>
                  <Field id="u-title" label="Job title" error={errors.title}>
                    <Input id="u-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Property consultant" />
                  </Field>
                  <Field id="u-email" label="Email" error={errors.email}>
                    <Input id="u-email" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} aria-invalid={!!errors.email} />
                  </Field>
                  <Field id="u-phone" label="Mobile" hint="10 digits, +91 added for you" error={errors.phone}>
                    <Input id="u-phone" inputMode="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} aria-invalid={!!errors.phone} />
                  </Field>
                  <Field id="u-role" label="Role" error={errors.roleId}>
                    <NativeSelect id="u-role" value={draft.roleId} onChange={(e) => setDraft({ ...draft, roleId: e.target.value })} disabled={draft.id === selfId} aria-invalid={!!errors.roleId}>
                      <option value="">Pick a role</option>
                      {options.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </NativeSelect>
                  </Field>
                  <Field id="u-branch" label="Branch" error={errors.branchId}>
                    <NativeSelect id="u-branch" value={draft.branchId} onChange={(e) => setDraft({ ...draft, branchId: e.target.value })}>
                      <option value="">No branch</option>
                      {options.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </NativeSelect>
                  </Field>
                  <Field id="u-manager" label="Reports to" error={errors.managerId}>
                    <NativeSelect id="u-manager" value={draft.managerId} onChange={(e) => setDraft({ ...draft, managerId: e.target.value })}>
                      <option value="">No manager</option>
                      {options.managers.filter((m) => m.id !== draft.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </NativeSelect>
                  </Field>
                </div>
                <Field id="u-teams" label="Teams" error={errors.teamIds}>
                  <CheckList id="u-teams" options={options.teams} value={draft.teamIds} onChange={(v) => setDraft({ ...draft, teamIds: v })} />
                </Field>
                <Field id="u-langs" label="Languages they speak" hint="Used for routing leads by language" error={errors.languages}>
                  <CheckList id="u-langs" options={LANGUAGES.map((l) => ({ id: l.value, name: l.label }))} value={draft.languages} onChange={(v) => setDraft({ ...draft, languages: v })} />
                </Field>
                <Field id="u-territories" label="Territories" hint="Micro-markets this person covers" error={errors.territoryIds}>
                  <CheckList id="u-territories" options={options.territories} value={draft.territoryIds} onChange={(v) => setDraft({ ...draft, territoryIds: v })} />
                </Field>
                {draft.id ? (
                  <label className="flex items-center gap-2 text-ui">
                    <input type="checkbox" className="size-4" checked={draft.isActive} disabled={draft.id === selfId} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
                    Active (can sign in and receive leads)
                  </label>
                ) : null}
              </fieldset>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {current && current.isActive && current.id !== selfId && canEdit ? (
                  <Button type="button" variant="ghost" className="text-danger-text" onClick={() => deactivate(current)} disabled={pending}>
                    Deactivate
                  </Button>
                ) : <span />}
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
                  {editable ? <Button type="submit" disabled={pending}>{pending ? 'Saving...' : draft.id ? 'Save changes' : 'Add person'}</Button> : null}
                </div>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={created !== null} onOpenChange={(o) => !o && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{created?.name} has been added</DialogTitle>
            <DialogDescription>Share this temporary password privately. It is shown only once. Email invites arrive with messaging in M7.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-sm border border-border bg-neutral-50 p-3 dark:bg-surface-raised">
            <UserRound className="size-4 text-fg-muted" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-ui-sm text-fg-muted">{created?.email}</span>
              <code data-testid="temp-password" className="font-mono text-body tabular-nums">{created?.password}</code>
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy password"
              onClick={() => {
                if (created) void navigator.clipboard.writeText(created.password).then(() => toast.success('Copied'));
              }}
            >
              <Copy aria-hidden />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreated(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
