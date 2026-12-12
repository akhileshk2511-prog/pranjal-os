'use client';
// Meta Lead Ads: per form mapping to campaign, source, sub-source and project, field mapping (with UTM stamp),
// on/off switch, "Pull historical leads" and the sync log.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Download, Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import type { MetaForm, MetaFormMapping } from '@/integrations/ads/meta';
import type { MetaSetup } from '../queries';
import { pullMetaHistorical, saveMetaMapping } from '../actions';

const CRM_FIELDS = ['name', 'first_name', 'last_name', 'phone', 'email', 'message', 'locality', 'budget', 'bhk', 'ignore'] as const;
// Mirrors DEFAULT_FIELD_MAP in integrations/ads/meta (kept here so no node crypto reaches the client bundle).
const DEFAULT_FIELD_MAP: Record<string, string> = { full_name: 'name', first_name: 'first_name', last_name: 'last_name', phone_number: 'phone', email: 'email', city: 'locality' };
const sel = 'h-8 w-full rounded-sm border border-border bg-surface px-2 text-ui-sm';

function defaults(pageId: string, f: MetaForm, existing?: MetaFormMapping): MetaFormMapping {
  if (existing) return existing;
  const fields: Record<string, string> = {};
  for (const q of f.questions) fields[q.key] = DEFAULT_FIELD_MAP[q.key] ?? (/budget/.test(q.key) ? 'budget' : /area|locality/.test(q.key) ? 'locality' : /bhk|bed/.test(q.key) ? 'bhk' : 'message');
  return { formId: f.id, pageId, formName: f.name, enabled: true, campaignId: null, sourceKey: 'meta_lead_ads', subSource: f.name, projectId: null, intent: /\brent/i.test(f.name) ? 'rent' : /resale|buy|sale/i.test(f.name) ? 'buy' : null, fields, utm: {} };
}

function FormCard({ pageId, form, setup, canEdit }: { pageId: string; form: MetaForm; setup: MetaSetup; canEdit: boolean }) {
  const router = useRouter();
  const [m, setM] = React.useState<MetaFormMapping>(() => defaults(pageId, form, setup.mappings[form.id]));
  const [pending, start] = React.useTransition();
  const saved = !!setup.mappings[form.id];
  const set = <K extends keyof MetaFormMapping>(k: K, v: MetaFormMapping[K]) => setM((x) => ({ ...x, [k]: v }));
  const save = () =>
    start(async () => {
      const r = await saveMetaMapping({ ...m, fields: m.fields as Record<string, (typeof CRM_FIELDS)[number]>, intent: m.intent ?? null });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success('Mapping saved');
        router.refresh();
      }
    });
  const pull = () =>
    start(async () => {
      const r = await pullMetaHistorical({ formId: form.id, sinceDays: 30 });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(`Pulled ${r.data.fetched}: ${r.data.created} added, ${r.data.duplicates} already in CRM${r.data.failed ? `, ${r.data.failed} failed` : ''}`);
        router.refresh();
      }
    });
  return (
    <Card data-testid={`meta-form-${form.id}`}>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-ui font-semibold">{form.name}</CardTitle>
          <p className="text-ui-xs text-fg-muted">Form id {form.id}</p>
        </div>
        <div className="flex items-center gap-2">
          {saved ? <Badge variant="success">Mapped</Badge> : <Badge>Using defaults</Badge>}
          <label className="flex items-center gap-2 text-ui-sm">
            <Switch checked={m.enabled} disabled={!canEdit} onCheckedChange={(v) => set('enabled', v)} aria-label="Accept leads from this form" /> On
          </label>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-ui-sm">
            <span className="text-fg-muted">Campaign</span>
            <select className={sel} disabled={!canEdit} value={m.campaignId ?? ''} onChange={(e) => set('campaignId', e.target.value || null)}>
              <option value="">None</option>
              {setup.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-ui-sm">
            <span className="text-fg-muted">Source</span>
            <select className={sel} disabled={!canEdit} value={m.sourceKey} onChange={(e) => set('sourceKey', e.target.value)}>
              {!setup.sources.some((s) => s.key === m.sourceKey) ? <option value={m.sourceKey}>{m.sourceKey}</option> : null}
              {setup.sources.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-ui-sm">
            <span className="text-fg-muted">Sub-source</span>
            <Input className="h-8" disabled={!canEdit} value={m.subSource ?? ''} onChange={(e) => set('subSource', e.target.value || null)} />
          </label>
          <label className="space-y-1 text-ui-sm">
            <span className="text-fg-muted">Project</span>
            <select className={sel} disabled={!canEdit} value={m.projectId ?? ''} onChange={(e) => set('projectId', e.target.value || null)}>
              <option value="">None</option>
              {setup.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-ui-sm">
            <span className="text-fg-muted">Intent</span>
            <select className={sel} disabled={!canEdit} value={m.intent ?? ''} onChange={(e) => set('intent', (e.target.value || null) as MetaFormMapping['intent'])}>
              <option value="">From the form</option>
              <option value="rent">Rent</option>
              <option value="buy">Buy</option>
              <option value="lease">Lease</option>
              <option value="invest">Invest</option>
            </select>
          </label>
          {(['utmSource', 'utmMedium', 'utmCampaign'] as const).map((k) => (
            <label key={k} className="space-y-1 text-ui-sm">
              <span className="text-fg-muted">{k === 'utmSource' ? 'UTM source' : k === 'utmMedium' ? 'UTM medium' : 'UTM campaign'}</span>
              <Input className="h-8" disabled={!canEdit} placeholder="From the ad" value={m.utm?.[k] ?? ''} onChange={(e) => set('utm', { ...m.utm, [k]: e.target.value || undefined })} />
            </label>
          ))}
        </div>
        <div>
          <p className="mb-2 text-ui-sm font-medium">Field mapping</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {form.questions.map((q) => (
              <label key={q.key} className="flex items-center gap-2 text-ui-sm">
                <span className="w-40 shrink-0 truncate text-fg-muted" title={q.key}>{q.label}</span>
                <select className={sel} disabled={!canEdit} value={m.fields[q.key] ?? 'message'} onChange={(e) => set('fields', { ...m.fields, [q.key]: e.target.value })}>
                  {CRM_FIELDS.map((f) => <option key={f} value={f}>{f === 'ignore' ? 'Do not import' : f.replace('_', ' ')}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={save}><Save /> Save mapping</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={pull} data-testid="meta-pull"><Download /> Pull historical leads (30 days)</Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function MetaMapping({ setup, canEdit }: { setup: MetaSetup; canEdit: boolean }) {
  return (
    <div className="space-y-6" data-testid="meta-mapping">
      <p className="text-ui-sm text-fg-muted">
        {setup.mode === 'mock' ? 'Mock connection: the pages and forms below are clearly fake samples. ' : ''}
        Leads from a form that is switched off are logged and ignored. Unmapped questions are added to the enquiry message.
      </p>
      {setup.pages.length === 0 ? <p className="text-ui-sm text-fg-muted">No Facebook pages found for this connection.</p> : null}
      {setup.pages.map((p) => (
        <section key={p.id} className="space-y-3">
          <h3 className="font-display text-h4 font-semibold">{p.name}</h3>
          {p.forms.map((f) => <FormCard key={f.id} pageId={p.id} form={f} setup={setup} canEdit={canEdit} />)}
        </section>
      ))}
      <section>
        <h3 className="mb-2 font-display text-h4 font-semibold">Sync log</h3>
        {setup.syncLogs.length === 0 ? (
          <p className="text-ui-sm text-fg-muted">No historical pulls yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border text-ui-sm" data-testid="sync-logs">
            {setup.syncLogs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <Badge variant={l.status === 'succeeded' ? 'success' : l.status === 'failed' ? 'danger' : 'info'}>{l.status}</Badge>
                <span>{l.kind.replaceAll('_', ' ')}</span>
                <span className="text-fg-muted">{new Date(l.startedAt).toLocaleString('en-IN')}</span>
                <span className="text-fg-muted">{l.records ?? 0} leads added</span>
                {l.error ? <span className="text-danger-text">{l.error}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
