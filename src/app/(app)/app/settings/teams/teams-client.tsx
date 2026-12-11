'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Avatar, AvatarFallback, initials } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import { saveTeam, setTeamDeleted } from '@/modules/admin/teams-actions';
import type { TeamRow } from '@/modules/admin/teams-queries';
import { TEAM_KIND_LABELS, TEAM_KINDS } from '@/modules/admin/teams-schema';
import type { Option } from '@/modules/admin/users-queries';

type Kind = (typeof TEAM_KINDS)[number];
type Draft = { id?: string; name: string; kind: Kind; branchId: string; leadUserId: string; memberIds: string[] };
const EMPTY: Draft = { name: '', kind: 'sales', branchId: '', leadUserId: '', memberIds: [] };

export function TeamsClient({ teams: initial, people, branches, canEdit }: { teams: TeamRow[]; people: Option[]; branches: Option[]; canEdit: boolean }) {
  const router = useRouter();
  const [teams, setTeams] = React.useState(initial);
  // Server data wins after router.refresh(): reset local (optimistic) state when the prop changes.
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setTeams(initial);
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
      const res = await saveTeam({ ...draft, branchId: draft.branchId || null, leadUserId: draft.leadUserId || null });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(draft.id ? 'Team updated' : 'Team created');
      setDraft(null);
      router.refresh();
    });
  };

  const remove = (t: TeamRow) => {
    const before = teams;
    setTeams((ts) => ts.filter((x) => x.id !== t.id));
    startTransition(async () => {
      const res = await setTeamDeleted({ id: t.id, deleted: true });
      if (!res.ok) {
        setTeams(before);
        toast.error(res.error);
        return;
      }
      toast(`Deleted ${t.name}`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: async () => {
            const undo = await setTeamDeleted({ id: t.id, deleted: false });
            if (undo.ok) router.refresh();
            else toast.error(undo.error);
          },
        },
      });
      router.refresh();
    });
  };

  const memberOptions = draft ? people.filter((p) => draft.memberIds.includes(p.id)) : [];

  return (
    <>
      <BackToSettings />
      <PageHeader
        title="Teams"
        description="Teams drive lead routing, data scope for managers and leaderboards."
        actions={canEdit ? <Button onClick={() => open(EMPTY)}><Plus aria-hidden /> New team</Button> : null}
      />
      <SettingsBody>
        {!canEdit ? <ReadOnlyNote /> : null}
        {teams.length === 0 ? (
          <EmptyState
            title="No teams yet"
            description="Create a Sales team and a Calling floor team to start routing leads."
            action={canEdit ? <Button onClick={() => open(EMPTY)}><Plus aria-hidden /> New team</Button> : undefined}
          />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {teams.map((t) => (
              <li key={t.id} className="rounded-md border border-border bg-surface p-4" data-testid="team-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display text-h4 font-semibold text-fg">{t.name}</h2>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-ui-sm text-fg-muted">
                      <Badge variant="neutral">{TEAM_KIND_LABELS[t.kind]}</Badge>
                      {t.branchName ? <span>{t.branchName}</span> : null}
                      <span className="flex items-center gap-1"><Users className="size-3.5" aria-hidden />{t.members.length}</span>
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${t.name}`}
                        onClick={() => open({ id: t.id, name: t.name, kind: t.kind, branchId: t.branchId ?? '', leadUserId: t.leadUserId ?? '', memberIds: t.members.map((m) => m.userId) })}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${t.name}`} onClick={() => remove(t)} disabled={pending}>
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </div>
                {t.members.length ? (
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {t.members.map((m) => (
                      <li key={m.userId} className="flex items-center gap-1.5 rounded-full border border-border py-0.5 pr-2.5 pl-0.5 text-ui-sm">
                        <Avatar className="size-6"><AvatarFallback className="text-[10px]">{initials(m.fullName)}</AvatarFallback></Avatar>
                        {m.fullName}
                        {m.isLead ? <Badge variant="brand">Lead</Badge> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-ui-sm text-fg-muted">No members yet.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </SettingsBody>

      <Sheet open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{draft?.id ? 'Edit team' : 'New team'}</SheetTitle>
            <SheetDescription>Members can belong to more than one team.</SheetDescription>
          </SheetHeader>
          {draft ? (
            <form onSubmit={save} className="flex flex-col gap-4 px-4 pb-6" noValidate>
              <Field id="team-name" label="Team name" error={errors.name}>
                <Input id="team-name" autoFocus value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-invalid={!!errors.name} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="team-kind" label="Type" error={errors.kind}>
                  <NativeSelect id="team-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Kind })}>
                    {TEAM_KINDS.map((k) => <option key={k} value={k}>{TEAM_KIND_LABELS[k]}</option>)}
                  </NativeSelect>
                </Field>
                <Field id="team-branch" label="Branch" error={errors.branchId}>
                  <NativeSelect id="team-branch" value={draft.branchId} onChange={(e) => setDraft({ ...draft, branchId: e.target.value })}>
                    <option value="">Any branch</option>
                    {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </NativeSelect>
                </Field>
              </div>
              <Field id="team-members" label="Members" error={errors.memberIds}>
                <CheckList
                  id="team-members"
                  options={people}
                  value={draft.memberIds}
                  onChange={(v) => setDraft({ ...draft, memberIds: v, leadUserId: v.includes(draft.leadUserId) ? draft.leadUserId : '' })}
                />
              </Field>
              <Field id="team-lead" label="Team lead" hint="Pick from the members above" error={errors.leadUserId}>
                <NativeSelect id="team-lead" value={draft.leadUserId} onChange={(e) => setDraft({ ...draft, leadUserId: e.target.value })} disabled={memberOptions.length === 0}>
                  <option value="">No lead</option>
                  {memberOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </NativeSelect>
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Saving...' : 'Save team'}</Button>
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
