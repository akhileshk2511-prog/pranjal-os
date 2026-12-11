'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { formatPhone } from '@/lib/format';
import { saveBranch, setBranchDeleted } from '@/modules/admin/branches-actions';
import type { BranchRow } from '@/modules/admin/branches-queries';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';

type Draft = { id?: string; name: string; code: string; address: string; phone: string; isHeadOffice: boolean };
const EMPTY: Draft = { name: '', code: '', address: '', phone: '', isHeadOffice: false };

export function BranchesClient({ rows: initial, canEdit }: { rows: BranchRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initial);
  // Server data wins after router.refresh(): reset local (optimistic) state when the prop changes.
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRows(initial);
  }
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, startTransition] = React.useTransition();

  const open = (d: Draft) => {
    setErrors({});
    setDraft(d);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    startTransition(async () => {
      const res = await saveBranch(draft);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(draft.id ? 'Branch updated' : 'Branch added');
      setDraft(null);
      router.refresh();
    });
  };

  const remove = (row: BranchRow) => {
    const before = rows;
    setRows((r) => r.filter((x) => x.id !== row.id)); // optimistic
    startTransition(async () => {
      const res = await setBranchDeleted({ id: row.id, deleted: true });
      if (!res.ok) {
        setRows(before);
        toast.error(res.error);
        return;
      }
      toast(`Deleted ${row.name}`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            const undo = await setBranchDeleted({ id: row.id, deleted: false });
            if (undo.ok) router.refresh();
            else toast.error(undo.error);
          },
        },
      });
      router.refresh();
    });
  };

  return (
    <>
      <BackToSettings />
      <PageHeader
        title="Branches"
        description="Offices that people, walk-ins and keys belong to."
        actions={canEdit ? <Button onClick={() => open(EMPTY)}><Plus aria-hidden /> Add branch</Button> : null}
      />
      <SettingsBody>
        {!canEdit ? <ReadOnlyNote /> : null}
        {rows.length === 0 ? (
          <EmptyState
            title="No branches yet"
            description="Add your office so people, walk-ins and keys can be linked to it."
            action={canEdit ? <Button onClick={() => open(EMPTY)}><Plus aria-hidden /> Add branch</Button> : undefined}
          />
        ) : (
          <div className="overflow-hidden rounded-md border border-border bg-surface">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Branch</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead className="max-md:hidden">Address</TableHead>
                  <TableHead className="text-right">People</TableHead>
                  {canEdit ? <TableHead className="w-24"><span className="sr-only">Actions</span></TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium">
                        <Building2 className="size-4 text-fg-muted" aria-hidden />
                        {b.name}
                        {b.isHeadOffice ? <Badge variant="brand">Head office</Badge> : null}
                      </span>
                      {b.phone ? <span className="block text-ui-sm text-fg-muted tabular-nums">{formatPhone(b.phone)}</span> : null}
                    </TableCell>
                    <TableCell className="tabular-nums">{b.code}</TableCell>
                    <TableCell className="max-w-xs truncate text-fg-muted max-md:hidden">{b.address ?? 'Not set'}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.userCount}</TableCell>
                    {canEdit ? (
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${b.name}`}
                            onClick={() => open({ id: b.id, name: b.name, code: b.code, address: b.address ?? '', phone: b.phone ?? '', isHeadOffice: b.isHeadOffice })}
                          >
                            <Pencil aria-hidden />
                          </Button>
                          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${b.name}`} disabled={pending} onClick={() => remove(b)}>
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SettingsBody>

      <Sheet open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{draft?.id ? 'Edit branch' : 'Add branch'}</SheetTitle>
            <SheetDescription>Branch codes appear on invoices and receipts.</SheetDescription>
          </SheetHeader>
          {draft ? (
            <form onSubmit={save} className="flex flex-col gap-4 px-4 pb-6" noValidate>
              <Field id="br-name" label="Branch name" error={errors.name}>
                <Input id="br-name" autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-invalid={!!errors.name} />
              </Field>
              <Field id="br-code" label="Code" hint="2 to 12 letters or numbers, like AW-01" error={errors.code}>
                <Input id="br-code" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })} aria-invalid={!!errors.code} className="uppercase" />
              </Field>
              <Field id="br-phone" label="Phone" error={errors.phone}>
                <Input id="br-phone" inputMode="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
              </Field>
              <Field id="br-address" label="Address" error={errors.address}>
                <Textarea id="br-address" rows={3} value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
              </Field>
              <label className="flex items-center gap-2 text-ui">
                <input type="checkbox" className="size-4" checked={draft.isHeadOffice} onChange={(e) => setDraft({ ...draft, isHeadOffice: e.target.checked })} />
                This is the head office
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save branch'}</Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
