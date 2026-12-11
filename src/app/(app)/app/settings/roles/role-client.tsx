'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { AppModule, FieldAccessLevel, PermAction, PermissionMap } from '@/lib/auth/types';
import { ALL_ACTIONS } from '@/lib/rbac/matrix';
import { cn } from '@/lib/utils';
import { cloneRole, deleteRole, saveRole, type RoleDetail } from '@/modules/admin/roles';
import {
  FIELD_ACCESS_OPTIONS,
  FIELD_CATALOGUE,
  MODULE_GROUPS,
  SCOPE_OPTIONS,
  diffFieldRules,
  diffPermissions,
  moduleLabel,
  setCell,
  type FieldRuleRow,
  type ScopeOption,
} from '@/modules/admin/roles-matrix';

const selectClass =
  'h-8 w-full min-w-[4.5rem] rounded-xs border border-border bg-surface px-1.5 text-small text-fg focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60 max-md:h-11';

const SCOPE_LABEL: Record<ScopeOption, string> = { none: 'None', own: 'Own', team: 'Team', branch: 'Branch', all: 'All' };
const ACTION_LABEL: Record<PermAction, string> = {
  view: 'View', create: 'Create', edit: 'Edit', delete: 'Delete', export: 'Export', import: 'Import', approve: 'Approve', assign: 'Assign',
};
const ACCESS_LABEL: Record<FieldAccessLevel, string> = { hidden: 'Hidden', masked: 'Masked', read: 'Read only', edit: 'Can edit' };

function fieldLabel(entity: string, field: string): string {
  const c = FIELD_CATALOGUE.find((f) => f.entity === entity && f.field === field);
  return c ? `${c.entityLabel}: ${c.label}` : `${entity}.${field}`;
}

export function RoleEditor({ role, canEdit, canDelete }: { role: RoleDetail; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? '');
  const [perms, setPerms] = useState<PermissionMap>(role.permissions);
  const [rules, setRules] = useState<FieldRuleRow[]>(role.fieldRules);
  const [error, setError] = useState<string | null>(null);

  const changeCount = useMemo(
    () =>
      Object.keys(diffPermissions(role.permissions, perms)).length +
      Object.keys(diffFieldRules(role.fieldRules, rules)).length +
      (name !== role.name ? 1 : 0) +
      (description !== (role.description ?? '') ? 1 : 0),
    [role, perms, rules, name, description],
  );

  const unusedFields = FIELD_CATALOGUE.filter((c) => !rules.some((r) => r.entity === c.entity && r.field === c.field));

  function save() {
    setError(null);
    start(async () => {
      const res = await saveRole({ roleId: role.id, name, description, permissions: perms, fieldRules: rules });
      if (!res.ok) {
        const detail = res.fieldErrors ? Object.values(res.fieldErrors).flat()[0] : undefined;
        setError(detail ?? res.error);
        toast.error(detail ?? res.error);
        return;
      }
      toast.success(`Saved ${res.data.changeCount} change${res.data.changeCount === 1 ? '' : 's'} to ${name}`);
      router.refresh();
    });
  }

  function reset() {
    setName(role.name);
    setDescription(role.description ?? '');
    setPerms(role.permissions);
    setRules(role.fieldRules);
    setError(null);
  }

  function remove() {
    start(async () => {
      const res = await deleteRole({ roleId: role.id });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Deleted ${role.name}`);
      router.push('/app/settings/roles');
      router.refresh();
    });
  }

  return (
    <div className="px-4 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 pt-4 pb-6">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-h2 font-bold text-fg">{role.name}</h1>
            {role.isSystem ? <Badge>System role</Badge> : <Badge variant="brand">Custom role</Badge>}
            <span className="text-small text-fg-muted tabular-nums">
              {role.userCount} {role.userCount === 1 ? 'user' : 'users'}
            </span>
          </div>
          <div className="grid max-w-2xl gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="role-name">Role name</Label>
              <Input id="role-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="role-desc">Description</Label>
              <Textarea id="role-desc" rows={1} value={description} onChange={(e) => setDescription(e.target.value)} disabled={!canEdit} />
            </div>
          </div>
        </div>
        {canDelete ? (
          <Button variant="secondary" onClick={remove} disabled={pending}>
            <Trash2 aria-hidden /> Delete role
          </Button>
        ) : null}
      </div>

      <section aria-labelledby="matrix-h" className="mb-10">
        <h2 id="matrix-h" className="mb-1 font-display text-h3 font-semibold text-fg">Module permissions</h2>
        <p className="mb-3 text-small text-fg-muted">
          Own means records they own. Team, Branch and All widen it. Giving any action also gives View at that scope.
        </p>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-small" aria-describedby="matrix-h">
            <thead className="sticky top-0 z-10 bg-neutral-50 dark:bg-surface-raised">
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-neutral-50 px-3 py-2 text-left font-medium text-fg-muted dark:bg-surface-raised">
                  Module
                </th>
                {ALL_ACTIONS.map((a) => (
                  <th key={a} scope="col" className="px-2 py-2 text-left font-medium text-fg-muted">
                    {ACTION_LABEL[a]}
                  </th>
                ))}
              </tr>
            </thead>
            {MODULE_GROUPS.map((g) => (
              <tbody key={g.label}>
                <tr>
                  <th colSpan={ALL_ACTIONS.length + 1} scope="colgroup" className="bg-surface px-3 pt-4 pb-1 text-left text-caption font-semibold tracking-wide text-fg-muted uppercase">
                    {g.label}
                  </th>
                </tr>
                {g.modules.map((m) => (
                  <MatrixRow key={m} module={m} perms={perms} disabled={!canEdit} onChange={(a, v) => setPerms((p) => setCell(p, m, a, v))} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>

      <section aria-labelledby="fields-h" className="mb-10 max-w-3xl">
        <h2 id="fields-h" className="mb-1 font-display text-h3 font-semibold text-fg">Field rules</h2>
        <p className="mb-3 text-small text-fg-muted">
          Hide or mask sensitive fields for this role, even where the module is visible. Masked phones show as +91 9XXXX XX123.
        </p>
        {rules.length === 0 ? <p className="mb-3 text-small text-fg-muted">No field rules. Every visible field is shown in full.</p> : null}
        <ul className="mb-3 divide-y divide-border rounded-md border border-border" aria-label="Field rules">
          {rules.map((r, i) => (
            <li key={`${r.entity}.${r.field}`} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 text-ui text-fg">{fieldLabel(r.entity, r.field)}</span>
              <select
                aria-label={`Access for ${fieldLabel(r.entity, r.field)}`}
                className={cn(selectClass, 'w-36')}
                value={r.access}
                disabled={!canEdit}
                onChange={(e) =>
                  setRules((rs) => rs.map((x, j) => (j === i ? { ...x, access: e.target.value as FieldAccessLevel } : x)))
                }
              >
                {FIELD_ACCESS_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {ACCESS_LABEL[o]}
                  </option>
                ))}
              </select>
              {canEdit ? (
                <Button variant="ghost" size="icon-sm" aria-label={`Remove rule for ${fieldLabel(r.entity, r.field)}`} onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))}>
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit && unusedFields.length > 0 ? (
          <div className="flex items-center gap-2">
            <select
              aria-label="Add a field rule"
              className={cn(selectClass, 'w-72')}
              value=""
              onChange={(e) => {
                const c = unusedFields.find((f) => `${f.entity}.${f.field}` === e.target.value);
                if (c) setRules((rs) => [...rs, { entity: c.entity, field: c.field, access: 'masked' }]);
              }}
            >
              <option value="">Add a rule for a field...</option>
              {unusedFields.map((f) => (
                <option key={`${f.entity}.${f.field}`} value={`${f.entity}.${f.field}`}>
                  {f.entityLabel}: {f.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </section>

      {canEdit ? (
        <div
          className={cn(
            'sticky bottom-0 z-30 -mx-4 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 max-md:bottom-16',
            changeCount === 0 && !error && 'hidden',
          )}
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={save} disabled={pending || changeCount === 0}>
              {pending ? 'Saving...' : 'Save changes'}
            </Button>
            <Button variant="ghost" onClick={reset} disabled={pending}>
              Discard
            </Button>
            {error ? (
              <p className="text-small text-danger-text">{error}</p>
            ) : (
              <p className="text-small text-fg-muted">
                {changeCount} unsaved change{changeCount === 1 ? '' : 's'}
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-small text-fg-muted">You can view this role but not change it.</p>
      )}
    </div>
  );
}

function MatrixRow({
  module,
  perms,
  disabled,
  onChange,
}: {
  module: AppModule;
  perms: PermissionMap;
  disabled: boolean;
  onChange: (a: PermAction, v: ScopeOption) => void;
}) {
  const row = perms[module] ?? {};
  const label = moduleLabel(module);
  return (
    <tr className="border-t border-border hover:bg-brand-50/40 dark:hover:bg-surface-raised">
      <th scope="row" className="sticky left-0 bg-surface px-3 py-1.5 text-left font-medium whitespace-nowrap text-fg">
        {label}
      </th>
      {ALL_ACTIONS.map((a) => {
        const v: ScopeOption = row[a] ?? 'none';
        return (
          <td key={a} className="px-2 py-1.5">
            <select
              aria-label={`${label} ${ACTION_LABEL[a]}`}
              data-testid={`perm-${module}-${a}`}
              className={cn(selectClass, v === 'none' && 'text-fg-muted')}
              value={v}
              disabled={disabled}
              onChange={(e) => onChange(a, e.target.value as ScopeOption)}
            >
              {SCOPE_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {SCOPE_LABEL[o]}
                </option>
              ))}
            </select>
          </td>
        );
      })}
    </tr>
  );
}

export function CloneRoleButton({ roles }: { roles: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState(roles[0]?.id ?? '');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await cloneRole({ sourceRoleId: source, name });
      if (!res.ok) {
        setError(res.fieldErrors?.name?.[0] ?? res.error);
        return;
      }
      setOpen(false);
      toast.success(`Created ${name}`);
      router.push(`/app/settings/roles/${res.data.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden /> New role
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New role</DialogTitle>
            <DialogDescription>Start from an existing role, then adjust its permissions.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="clone-source">Copy permissions from</Label>
            <select id="clone-source" className={cn(selectClass, 'h-9')} value={source} onChange={(e) => setSource(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="clone-name">Role name</Label>
            <Input id="clone-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, Senior agent" autoFocus />
          </div>
          {error ? <p className="text-small text-danger-text">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={pending || name.trim().length < 2}>
              <Copy aria-hidden /> {pending ? 'Creating...' : 'Create role'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
