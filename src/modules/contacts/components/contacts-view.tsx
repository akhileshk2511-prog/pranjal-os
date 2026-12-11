'use client';
// Contacts: everyone the business knows (leads, buyers, tenants, owners, landlords, co-brokers, partners, vendors),
// with role chips, tags, and a panel showing related leads, listings and consents. Two selected rows can be merged.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GitMerge, Plus, Tag, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { DataTable, DetailPanel, FactGrid, PanelSection, useDetailPanel, type BulkAction, type DataColumn, type FilterDef } from '@/components/app/data';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate, formatPhone, formatRelative } from '@/lib/format';
import { MergeDialog } from '@/modules/leads/components/merge-dialog';
import { fetchContactDetail, setContactRoles, tagContacts, untagContact } from '../actions';
import type { ContactDetail, ContactRow } from '../queries';
import { CONTACT_ROLES, ROLE_LABEL, ROLE_VARIANT, type ContactRole } from '../schema';

const showPhone = (p: string | null) => (p ? (/^\+91\d{10}$/.test(p) ? formatPhone(p) : p) : 'Hidden');
const PRIMARY_ROLES: ContactRole[] = ['lead', 'buyer', 'tenant', 'owner', 'landlord', 'co_broker', 'partner', 'vendor'];

function RoleChips({ roles }: { roles: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((r) => (
        <Badge key={r} variant={ROLE_VARIANT[r as ContactRole] ?? 'neutral'}>{ROLE_LABEL[r as ContactRole] ?? r}</Badge>
      ))}
    </span>
  );
}

export function ContactsView({ rows: initialRows, canEdit }: { rows: ContactRow[]; canEdit: boolean; canExport: boolean }) {
  const router = useRouter();
  const panel = useDetailPanel();
  const qc = useQueryClient();
  const [rows, setRows] = React.useState(initialRows);
  const [role, setRole] = React.useState<ContactRole | 'all'>('all');
  const [merge, setMerge] = React.useState<null | [string, string]>(null);
  const [prevInitial, setPrevInitial] = React.useState(initialRows);
  if (prevInitial !== initialRows) {
    setPrevInitial(initialRows);
    setRows(initialRows);
  }

  const counts = React.useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) for (const x of r.roles) c[x] = (c[x] ?? 0) + 1;
    return c;
  }, [rows]);
  const tagOptions = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) for (const t of r.tags) m.set(t.id, t.name);
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows]);
  const visible = React.useMemo(() => (role === 'all' ? rows : rows.filter((r) => r.roles.includes(role))), [rows, role]);

  const columns = React.useMemo<DataColumn<ContactRow>[]>(
    () => [
      { id: 'name', header: 'Name', width: 'minmax(200px,2fr)', value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
      { id: 'phone', header: 'Mobile', width: '150px', value: (r) => showPhone(r.phone), cell: (r) => <span className="tabular-nums">{showPhone(r.phone)}</span> },
      { id: 'roles', header: 'Roles', width: 'minmax(160px,1.5fr)', value: (r) => r.roles.join(', '), cell: (r) => <RoleChips roles={r.roles} /> },
      { id: 'tags', header: 'Tags', width: 'minmax(120px,1fr)', hideBelow: 'md', value: (r) => r.tags.map((t) => t.name).join(', ') },
      { id: 'leads', header: 'Leads', width: '80px', align: 'right', value: (r) => r.leadsCount, cell: (r) => (r.openLeads ? `${r.openLeads} open` : r.leadsCount || '') },
      { id: 'listings', header: 'Listings', width: '80px', align: 'right', hideBelow: 'md', value: (r) => r.listingsCount || null },
      { id: 'owner', header: 'Owner', width: '130px', hideBelow: 'lg', value: (r) => r.ownerName ?? '' },
      { id: 'created', header: 'Added', width: '110px', hideBelow: 'lg', value: (r) => new Date(r.createdAt), cell: (r) => formatDate(r.createdAt) },
    ],
    [],
  );
  const filters = React.useMemo<FilterDef<ContactRow>[]>(
    () => [
      { id: 'tag', label: 'Tag', kind: 'multi', options: tagOptions, test: (r, v) => r.tags.some((t) => (v as string[]).includes(t.id)) },
      { id: 'openLead', label: 'Has open lead', kind: 'boolean', test: (r, v) => (v ? r.openLeads > 0 : true) },
      { id: 'nri', label: 'NRI', kind: 'boolean', test: (r, v) => (v ? r.isNri : true) },
    ],
    [tagOptions],
  );

  const bulk: BulkAction<ContactRow>[] = canEdit
    ? [
        {
          id: 'tag', label: 'Add tag', icon: <Tag aria-hidden />,
          run: async (rs) => {
            const tag = window.prompt('Tag name');
            if (!tag?.trim()) return;
            const r = await tagContacts({ contactIds: rs.map((x) => x.id), tag });
            if (!r.ok) return void toast.error(r.error);
            const ids = new Set(rs.map((x) => x.id));
            setRows((prev) => prev.map((c) => (ids.has(c.id) && !c.tags.some((t) => t.id === r.data.tag.id) ? { ...c, tags: [...c.tags, r.data.tag] } : c)));
            toast.success(`Tagged ${r.data.tagged} contacts`);
          },
        },
        {
          id: 'merge', label: 'Merge', icon: <GitMerge aria-hidden />,
          run: (rs) => {
            if (rs.length !== 2) return void toast.error('Select exactly two contacts to merge');
            setMerge([rs[0]!.id, rs[1]!.id]);
          },
        },
      ]
    : [];

  const current = panel.panelId ? rows.find((r) => r.id === panel.panelId) ?? null : null;

  return (
    <>
      <PageHeader title="Contacts" description={`${rows.length.toLocaleString('en-IN')} people across every role.`} />
      <div className="flex flex-col gap-3 px-4 pb-10 md:px-6">
        <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Roles">
          <Button size="sm" className="rounded-full" variant={role === 'all' ? 'primary' : 'secondary'} aria-pressed={role === 'all'} onClick={() => setRole('all')}>
            All <span className="tabular-nums opacity-70">{rows.length}</span>
          </Button>
          {PRIMARY_ROLES.map((r) => (
            <Button key={r} size="sm" className="rounded-full" variant={role === r ? 'primary' : 'secondary'} aria-pressed={role === r} onClick={() => setRole(r)}>
              {ROLE_LABEL[r]} <span className="tabular-nums opacity-70">{counts[r] ?? 0}</span>
            </Button>
          ))}
        </div>
        <DataTable
          key={role}
          module="contacts"
          ariaLabel="Contacts"
          rows={visible}
          columns={columns}
          getRowId={(r) => r.id}
          searchText={(r) => `${r.name} ${r.phone ?? ''} ${r.email ?? ''} ${r.tags.map((t) => t.name).join(' ')}`}
          searchPlaceholder="Search name, mobile, email or tag"
          filters={filters}
          bulkActions={bulk}
          onOpen={(r) => panel.open(r.id)}
          activeId={panel.panelId}
          empty={<EmptyState title="No contacts here" description="People are added as leads come in, and when you add owners or partners." />}
        />
      </div>

      <DetailPanel
        open={!!panel.panelId}
        onClose={panel.close}
        title={current?.name ?? 'Contact'}
        subtitle={current ? [showPhone(current.phone), current.email].filter(Boolean).join(' · ') : undefined}
        badges={current ? <RoleChips roles={current.roles} /> : null}
      >
        {panel.panelId ? (
          <ContactPanel
            id={panel.panelId}
            canEdit={canEdit}
            onChanged={(patch) => {
              setRows((prev) => prev.map((c) => (c.id === panel.panelId ? { ...c, ...patch } : c)));
              void qc.invalidateQueries({ queryKey: ['contact-detail', panel.panelId] });
            }}
          />
        ) : null}
      </DetailPanel>

      {merge ? (
        <MergeDialog
          contactIds={merge}
          onClose={() => setMerge(null)}
          onMerged={(survivorId) => {
            setMerge(null);
            router.refresh();
            panel.open(survivorId);
          }}
        />
      ) : null}
    </>
  );
}

function ContactPanel({ id, canEdit, onChanged }: { id: string; canEdit: boolean; onChanged: (patch: Partial<ContactRow>) => void }) {
  const q = useQuery({ queryKey: ['contact-detail', id], queryFn: () => fetchContactDetail(id), staleTime: 30_000 });
  const [tag, setTag] = React.useState('');
  const c: ContactDetail | null | undefined = q.data;
  if (q.isLoading) return <p className="text-ui text-fg-muted">Loading</p>;
  if (!c) return <p className="text-ui text-fg-muted">This contact is not available.</p>;

  const toggleRole = async (r: ContactRole) => {
    const next = c.roles.includes(r) ? c.roles.filter((x) => x !== r) : [...c.roles, r];
    if (!next.length) return void toast.error('Keep at least one role');
    const res = await setContactRoles({ contactId: c.id, roles: next as ContactRole[] });
    if (!res.ok) return void toast.error(res.error);
    onChanged({ roles: res.data.roles });
  };
  const addTag = async () => {
    if (!tag.trim()) return;
    const res = await tagContacts({ contactIds: [c.id], tag });
    if (!res.ok) return void toast.error(res.error);
    setTag('');
    onChanged({ tags: c.tags.some((t) => t.id === res.data.tag.id) ? c.tags : [...c.tags, res.data.tag] });
  };
  const removeTag = async (tagId: string) => {
    const res = await untagContact({ contactId: c.id, tagId });
    if (!res.ok) return void toast.error(res.error);
    onChanged({ tags: c.tags.filter((t) => t.id !== tagId) });
  };

  return (
    <div>
      <PanelSection title="Basic info">
        <FactGrid
          items={[
            { label: 'Mobile', value: showPhone(c.phone) },
            { label: 'Email', value: c.email },
            { label: 'Other numbers', value: c.altPhones.map(showPhone).join(', ') },
            { label: 'City', value: c.city },
            { label: 'Language', value: c.language },
            { label: 'Owner', value: c.ownerName },
            { label: 'Added', value: formatDate(c.createdAt) },
            { label: 'Last contacted', value: c.lastContactedAt ? formatRelative(c.lastContactedAt) : 'Never' },
            { label: 'NRI', value: c.isNri ? 'Yes' : null },
            { label: 'Do not contact', value: c.doNotContact ? 'Yes' : null },
            { label: 'Merged records', value: c.merges || null },
          ]}
        />
        {c.notes ? <p className="mt-3 whitespace-pre-wrap text-ui">{c.notes}</p> : null}
      </PanelSection>

      <PanelSection title="Roles">
        <div className="flex flex-wrap gap-1.5">
          {CONTACT_ROLES.filter((r) => r !== 'other').map((r) => {
            const on = c.roles.includes(r);
            return (
              <button
                key={r}
                type="button"
                disabled={!canEdit}
                aria-pressed={on}
                onClick={() => toggleRole(r)}
                className={`rounded-full border px-2.5 py-0.5 text-ui-sm ${on ? 'border-primary bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg' : 'border-border text-fg-muted'} disabled:cursor-default`}
              >
                {ROLE_LABEL[r]}
              </button>
            );
          })}
        </div>
      </PanelSection>

      <PanelSection title="Tags">
        <div className="flex flex-wrap items-center gap-1.5">
          {c.tags.map((t) => (
            <Badge key={t.id} variant="neutral" className="gap-1">
              {t.name}
              {canEdit ? (
                <button type="button" aria-label={`Remove tag ${t.name}`} onClick={() => removeTag(t.id)}>
                  <X className="size-3" aria-hidden />
                </button>
              ) : null}
            </Badge>
          ))}
          {canEdit ? (
            <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); void addTag(); }}>
              <Input aria-label="New tag" className="h-8 w-36" value={tag} maxLength={40} onChange={(e) => setTag(e.target.value)} placeholder="Add a tag" />
              <Button size="sm" variant="secondary" type="submit"><Plus aria-hidden /> Add</Button>
            </form>
          ) : c.tags.length ? null : <span className="text-ui-sm text-fg-muted">No tags</span>}
        </div>
      </PanelSection>

      <PanelSection title={`Leads (${c.leads.length})`}>
        {c.leads.length ? (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {c.leads.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-2 text-ui">
                <span className="min-w-0 truncate">
                  {l.canOpen ? <Link className="font-medium text-primary hover:underline" href={`/app/leads/${l.id}`}>{l.code}</Link> : <span className="font-medium">{l.code}</span>}
                  {' · '}{l.stageName} · {l.ownerName ?? 'No owner'}
                </span>
                <span className="shrink-0 text-caption text-fg-muted">{formatDate(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-ui-sm text-fg-muted">No leads.</p>}
      </PanelSection>

      <PanelSection title={`Listings (${c.listings.length})`}>
        {c.listings.length ? (
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {c.listings.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 px-3 py-2 text-ui">
                <Link className="min-w-0 truncate text-primary hover:underline" href={`/app/listings?panel=${l.id}`}>{l.code} · {l.title}</Link>
                <Badge variant="neutral">{l.relation}</Badge>
              </li>
            ))}
          </ul>
        ) : <p className="text-ui-sm text-fg-muted">No listings.</p>}
      </PanelSection>

      <PanelSection title="Consent log">
        {c.consents.length ? (
          <ul className="flex flex-col gap-1 text-ui-sm">
            {c.consents.map((x, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{x.purpose.replace(/_/g, ' ')}: <strong>{x.status}</strong> <span className="text-fg-muted">via {x.source}</span></span>
                <span className="text-fg-muted">{formatDate(x.capturedAt)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-ui-sm text-fg-muted">No consent recorded.</p>}
      </PanelSection>
    </div>
  );
}
