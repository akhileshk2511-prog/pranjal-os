'use client';
// Six step campaign wizard: overview, tracking emails, tracking numbers, input channels, SMS short codes, review.
// Each step saves on its own; adds and removes are optimistic with an undo toast.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronLeft, Copy, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import {
  addChannel, addShortCode, addTrackingEmail, allocateNumber, removeTrackingEntry, saveCampaignOverview, setCampaignStatus, setWizardStep,
  updateEmbedOrigins,
} from '../actions';
import type { CampaignDetail, CampaignOptions } from '../queries';
import { CAMPAIGN_KINDS, CHANNEL_SOURCES, KIND_LABEL, STATUS_LABEL, WIZARD_STEPS, type CampaignKind } from '../schema';
import { presetLinks, trackingEmailFor } from '../utm';

type Props = { campaign: CampaignDetail | null; options: CampaignOptions; step: number; inboundDomain: string; canEdit: boolean };
type EntryKind = 'email' | 'number' | 'channel' | 'short_code';

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success('Copied');
  } catch {
    toast.error('Copy failed. Select the text and copy it by hand.');
  }
}

function CopyButton({ text, label }: { text: string; label: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={() => copyText(text)}>
      <Copy aria-hidden />
    </Button>
  );
}

export function CampaignWizard({ campaign, options, step: initialStep, inboundDomain, canEdit }: Props) {
  const router = useRouter();
  const [step, setStep] = React.useState(initialStep);
  const [seenStep, setSeenStep] = React.useState(initialStep);
  if (seenStep !== initialStep) {
    setSeenStep(initialStep);
    setStep(initialStep);
  }
  const [c, setC] = React.useState(campaign);
  const [seen, setSeen] = React.useState(campaign);
  if (seen !== campaign) {
    setSeen(campaign);
    setC(campaign);
  }

  const go = (n: number) => {
    if (!c) return;
    setStep(n);
    router.replace(`/app/campaigns/${c.id}?step=${n}`, { scroll: false });
    if (canEdit && c.status === 'draft' && n > c.wizardStep) void setWizardStep({ id: c.id, step: n });
  };

  const removeEntry = async (kind: EntryKind, id: string, label: string, drop: () => void, restoreLocal: () => void) => {
    drop();
    const res = await removeTrackingEntry({ kind, id });
    if (!res.ok) {
      restoreLocal();
      toast.error(res.error);
      return;
    }
    toast(`Removed ${label}`, {
      duration: 6000,
      action: {
        label: 'Undo',
        onClick: async () => {
          const u = await removeTrackingEntry({ kind, id, restore: true });
          if (u.ok) router.refresh();
          else toast.error(u.error);
        },
      },
    });
    router.refresh();
  };

  return (
    <>
      <Link href="/app/campaigns" className="inline-flex items-center gap-1 px-4 pt-4 text-ui-sm text-fg-muted hover:text-fg md:px-6">
        <ChevronLeft className="size-4" aria-hidden /> Campaigns
      </Link>
      <PageHeader
        title={c ? c.name : 'New campaign'}
        description={
          c ? (
            <span className="flex flex-wrap items-center gap-2">
              <Badge variant={c.status === 'active' ? 'success' : 'neutral'} data-testid="campaign-status">{STATUS_LABEL[c.status]}</Badge>
              <span className="font-mono text-ui-sm">{c.code}</span>
              <span>{KIND_LABEL[c.kind]}</span>
              <span>{c.leads} leads</span>
            </span>
          ) : (
            'Set up the campaign once. Tracking numbers, emails, forms and links then attribute every lead to it.'
          )
        }
      />
      <div className="px-4 pb-16 md:px-6">
        <nav aria-label="Wizard steps" className="mb-6">
          <ol className="flex flex-wrap gap-1">
            {WIZARD_STEPS.map((s) => {
              const enabled = !!c || s.n === 1;
              const done = !!c && (c.wizardStep > s.n || c.status !== 'draft');
              return (
                <li key={s.n}>
                  <button
                    type="button"
                    disabled={!enabled}
                    onClick={() => (c ? go(s.n) : setStep(s.n))}
                    aria-current={step === s.n ? 'step' : undefined}
                    className={cn(
                      'flex min-h-9 items-center gap-2 rounded-full border px-3 text-ui-sm max-md:min-h-11',
                      step === s.n ? 'border-brand-600 bg-brand-50 font-semibold text-brand-700 dark:bg-surface-raised dark:text-fg' : 'border-border text-fg-muted',
                      !enabled && 'opacity-50',
                    )}
                  >
                    <span className="flex size-5 items-center justify-center rounded-full bg-neutral-100 text-caption dark:bg-surface-raised">
                      {done ? <Check className="size-3" aria-hidden /> : s.n}
                    </span>
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="max-w-3xl">
          {step === 1 || !c ? (
            <OverviewStep campaign={c} options={options} canEdit={canEdit} onSaved={(id, isNew) => {
              if (isNew) router.replace(`/app/campaigns/${id}?step=2`);
              else go(2);
              router.refresh();
            }} />
          ) : step === 2 ? (
            <EmailsStep c={c} setC={setC} inboundDomain={inboundDomain} canEdit={canEdit} removeEntry={removeEntry} />
          ) : step === 3 ? (
            <NumbersStep c={c} setC={setC} canEdit={canEdit} removeEntry={removeEntry} />
          ) : step === 4 ? (
            <ChannelsStep c={c} setC={setC} canEdit={canEdit} removeEntry={removeEntry} />
          ) : step === 5 ? (
            <SmsStep c={c} setC={setC} canEdit={canEdit} removeEntry={removeEntry} />
          ) : (
            <ReviewStep c={c} setC={setC} canEdit={canEdit} />
          )}

          {c && step > 1 ? (
            <div className="mt-8 flex justify-between border-t border-border pt-4">
              <Button variant="secondary" onClick={() => go(step - 1)}>Back</Button>
              {step < 6 ? <Button onClick={() => go(step + 1)}>Continue</Button> : null}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

type StepProps = {
  c: CampaignDetail;
  setC: React.Dispatch<React.SetStateAction<CampaignDetail | null>>;
  canEdit: boolean;
  removeEntry: (kind: EntryKind, id: string, label: string, drop: () => void, restore: () => void) => Promise<void>;
};

function Section({ title, description, children }: { title: string; description: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-h3 font-semibold text-fg">{title}</h2>
        <p className="mt-1 text-ui-sm text-fg-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

function EntryList<T extends { id: string }>({ items, empty, render, testid }: { items: T[]; empty: string; render: (t: T) => React.ReactNode; testid: string }) {
  if (items.length === 0) return <p className="rounded-md border border-dashed border-border p-4 text-ui-sm text-fg-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid={testid}>
      {items.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">{render(t)}</li>
      ))}
    </ul>
  );
}

/* Step 1 */

function OverviewStep({ campaign, options, canEdit, onSaved }: { campaign: CampaignDetail | null; options: CampaignOptions; canEdit: boolean; onSaved: (id: string, isNew: boolean) => void }) {
  const [name, setName] = React.useState(campaign?.name ?? '');
  const [code, setCode] = React.useState(campaign?.code ?? '');
  const [kind, setKind] = React.useState<CampaignKind>(campaign?.kind ?? 'umbrella');
  const [projectId, setProjectId] = React.useState(campaign?.projectId ?? '');
  const [mm, setMm] = React.useState<string[]>(campaign?.microMarketIds ?? []);
  const [ownerUserId, setOwner] = React.useState(campaign?.ownerUserId ?? '');
  const [startDate, setStart] = React.useState(campaign?.startDate ?? '');
  const [endDate, setEnd] = React.useState(campaign?.endDate ?? '');
  const [budget, setBudget] = React.useState(campaign?.budgetPaise ? String(Math.round(campaign.budgetPaise / 100)) : '');
  const [description, setDescription] = React.useState(campaign?.description ?? '');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await saveCampaignOverview({
        id: campaign?.id,
        name,
        code: code || undefined,
        kind,
        projectId: projectId || null,
        microMarketIds: mm,
        ownerUserId: ownerUserId || null,
        startDate: startDate || null,
        endDate: endDate || null,
        budgetRupees: budget ? Number(budget.replace(/[^\d]/g, '')) : null,
        description: description || null,
      });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(campaign ? 'Campaign saved' : `Campaign created. Code ${res.data.code}`);
      onSaved(res.data.id, !campaign);
    });
  };

  return (
    <Section title="Overview" description="Name the campaign and say what it promotes: a new project, or listings across one or more localities.">
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2" aria-label="Campaign overview">
        <Field id="cmp-name" label="Campaign name" error={errors.name} className="md:col-span-2">
          <Input id="cmp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Lokhandwala rentals Meta" disabled={!canEdit} />
        </Field>
        <Field id="cmp-code" label="Campaign code" hint="Used as utm_campaign and in the tracking email. Leave empty to generate from the name." error={errors.code}>
          <Input id="cmp-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="lokhandwala-rentals-meta" disabled={!canEdit} />
        </Field>
        <Field id="cmp-kind" label="Type" error={errors.kind}>
          <NativeSelect id="cmp-kind" value={kind} onChange={(e) => setKind(e.target.value as CampaignKind)} disabled={!canEdit}>
            {CAMPAIGN_KINDS.map((k) => (
              <option key={k} value={k}>{KIND_LABEL[k]}</option>
            ))}
          </NativeSelect>
        </Field>
        {kind === 'project' ? (
          <Field id="cmp-project" label="Project" error={errors.projectId} className="md:col-span-2">
            <NativeSelect id="cmp-project" value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!canEdit}>
              <option value="">Pick a project</option>
              {options.projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
        <Field id="cmp-mm" label={kind === 'umbrella' ? 'Localities' : 'Localities (optional)'} error={errors.microMarketIds} className="md:col-span-2">
          <CheckList id="cmp-mm" options={options.microMarkets} value={mm} onChange={setMm} disabled={!canEdit} />
        </Field>
        <Field id="cmp-owner" label="Owner" error={errors.ownerUserId}>
          <NativeSelect id="cmp-owner" value={ownerUserId} onChange={(e) => setOwner(e.target.value)} disabled={!canEdit}>
            <option value="">Me</option>
            {options.owners.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="cmp-budget" label="Budget (₹)" hint="Total planned spend. Used for cost per lead." error={errors.budgetRupees}>
          <Input id="cmp-budget" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="1,50,000" disabled={!canEdit} />
        </Field>
        <Field id="cmp-start" label="Start date" error={errors.startDate}>
          <Input id="cmp-start" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field id="cmp-end" label="End date" error={errors.endDate}>
          <Input id="cmp-end" type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field id="cmp-desc" label="Notes" error={errors.description} className="md:col-span-2">
          <Textarea id="cmp-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} disabled={!canEdit} />
        </Field>
        {canEdit ? (
          <div className="md:col-span-2">
            <Button type="submit" disabled={pending}>{campaign ? 'Save and continue' : 'Create and continue'}</Button>
          </div>
        ) : null}
      </form>
    </Section>
  );
}

/* Step 2 */

const PARSERS = ['99acres', 'magicbricks', 'housing', 'nobroker', 'square_yards'] as const;

function EmailsStep({ c, setC, inboundDomain, canEdit, removeEntry }: StepProps & { inboundDomain: string }) {
  const [tag, setTag] = React.useState('');
  const [parser, setParser] = React.useState('');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();
  const router = useRouter();
  const preview = trackingEmailFor(tag.trim().toLowerCase() || c.code, inboundDomain);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await addTrackingEmail({ campaignId: c.id, tag: tag.trim() || undefined, parser: (parser || null) as (typeof PARSERS)[number] | null, sourceKey: parser || 'tracking_email' });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setErrors({});
      setTag('');
      setC((x) => x && { ...x, trackingEmails: [...x.trackingEmails, { id: res.data.id, address: res.data.address, sourceKey: parser || 'tracking_email', parser: parser || null, isActive: true }] });
      toast.success(`Tracking email ${res.data.address} added`);
      router.refresh();
    });
  };

  return (
    <Section
      title="Tracking emails"
      description="Give portals and partners an address that belongs to this campaign. Mails sent there become leads attributed to it."
    >
      <EntryList
        items={c.trackingEmails}
        testid="tracking-emails"
        empty="No tracking email yet."
        render={(t) => (
          <>
            <span className="min-w-0 flex-1 font-mono text-ui-sm" data-testid="tracking-email">{t.address}</span>
            {t.parser ? <Badge variant="neutral">Parser: {t.parser}</Badge> : null}
            <CopyButton text={t.address} label={`Copy ${t.address}`} />
            {canEdit ? (
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${t.address}`} onClick={() => {
                const before = c.trackingEmails;
                return removeEntry('email', t.id, t.address,
                  () => setC((x) => x && { ...x, trackingEmails: x.trackingEmails.filter((e) => e.id !== t.id) }),
                  () => setC((x) => x && { ...x, trackingEmails: before }));
              }}>
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </>
        )}
      />
      {canEdit ? (
        <form onSubmit={add} className="grid gap-3 rounded-md border border-border p-4 md:grid-cols-[1fr_1fr_auto] md:items-end" aria-label="Add tracking email">
          <Field id="te-tag" label="Tag" hint={`Address: ${preview}`} error={errors.tag}>
            <Input id="te-tag" value={tag} onChange={(e) => setTag(e.target.value)} placeholder={c.code} />
          </Field>
          <Field id="te-parser" label="Mail format">
            <NativeSelect id="te-parser" value={parser} onChange={(e) => setParser(e.target.value)}>
              <option value="">Any (generic parser)</option>
              {PARSERS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </NativeSelect>
          </Field>
          <Button type="submit" disabled={pending}>Add tracking email</Button>
        </form>
      ) : null}
    </Section>
  );
}

/* Step 3 */

function NumbersStep({ c, setC, canEdit, removeEntry }: StepProps) {
  const [label, setLabel] = React.useState('');
  const [forwardTo, setForwardTo] = React.useState('');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();
  const router = useRouter();

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await allocateNumber({ campaignId: c.id, label, forwardTo: forwardTo || null });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setErrors({});
      setLabel('');
      setC((x) => x && { ...x, trackingNumbers: [...x.trackingNumbers, { id: res.data.id, number: res.data.number, label, provider: 'mock', sourceKey: 'inbound_call', forwardTo: forwardTo || null, isActive: true }] });
      toast.success(`Allocated ${res.data.number}`);
      router.refresh();
    });
  };

  return (
    <Section
      title="Tracking numbers"
      description="Print a different number on each hoarding, ad or portal. Calls to it ring your team and land as leads for this campaign. In development numbers come from a mock pool."
    >
      <EntryList
        items={c.trackingNumbers}
        testid="tracking-numbers"
        empty="No tracking number yet."
        render={(n) => (
          <>
            <span className="font-mono text-ui" data-testid="tracking-number">{n.number}</span>
            <span className="min-w-0 flex-1 text-ui-sm text-fg-muted">{n.label}{n.forwardTo ? ` | rings ${n.forwardTo}` : ''}</span>
            <Badge variant="neutral">{n.provider}</Badge>
            <CopyButton text={n.number} label={`Copy ${n.number}`} />
            {canEdit ? (
              <Button variant="ghost" size="icon-sm" aria-label={`Release ${n.number}`} onClick={() => {
                const before = c.trackingNumbers;
                return removeEntry('number', n.id, n.number,
                  () => setC((x) => x && { ...x, trackingNumbers: x.trackingNumbers.filter((e) => e.id !== n.id) }),
                  () => setC((x) => x && { ...x, trackingNumbers: before }));
              }}>
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </>
        )}
      />
      {canEdit ? (
        <form onSubmit={add} className="grid gap-3 rounded-md border border-border p-4 md:grid-cols-[1fr_1fr_auto] md:items-end" aria-label="Allocate tracking number">
          <Field id="tn-label" label="Where is it used" error={errors.label}>
            <Input id="tn-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Link Road hoarding" />
          </Field>
          <Field id="tn-forward" label="Ring (optional)" hint="Queue or number calls go to. Default: the routing rules." error={errors.forwardTo}>
            <Input id="tn-forward" value={forwardTo} onChange={(e) => setForwardTo(e.target.value)} placeholder="Rentals queue" />
          </Field>
          <Button type="submit" disabled={pending}>Allocate number</Button>
        </form>
      ) : null}
    </Section>
  );
}

/* Step 4 */

const noopSubscribe = () => () => {};

function embedSnippet(origin: string, formKey: string): string {
  return `<div id="pranjal-form"></div>\n<script src="${origin}/embed/form.js" data-form-key="${formKey}" data-target="#pranjal-form" async></script>`;
}

function parseOrigins(text: string): { ok: string[]; bad: string[] } {
  const ok: string[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/[\s,]+/).filter(Boolean)) {
    try {
      const u = new URL(raw.includes('://') ? raw : `https://${raw}`);
      ok.push(u.origin);
    } catch {
      bad.push(raw);
    }
  }
  return { ok: [...new Set(ok)], bad };
}

function OriginsEditor({ channelId, initial, canEdit }: { channelId: string; initial: string[]; canEdit: boolean }) {
  const [text, setText] = React.useState(initial.join('\n'));
  const [pending, start] = React.useTransition();
  const save = () =>
    start(async () => {
      const { ok, bad } = parseOrigins(text);
      if (bad.length) {
        toast.error(`Not a website address: ${bad.join(', ')}`);
        return;
      }
      const res = await updateEmbedOrigins({ channelId, allowedOrigins: ok });
      if (res.ok) toast.success('Allowed websites saved');
      else toast.error(res.error);
    });
  return (
    <div className="flex w-full flex-col gap-2">
      <Field id={`orig-${channelId}`} label="Websites allowed to post" hint="One per line, for example https://www.example.com">
        <Textarea id={`orig-${channelId}`} rows={2} value={text} onChange={(e) => setText(e.target.value)} disabled={!canEdit} />
      </Field>
      {canEdit ? (
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={save} disabled={pending}>Save websites</Button>
      ) : null}
    </div>
  );
}

function ChannelsStep({ c, setC, canEdit, removeEntry }: StepProps) {
  const [sourceKey, setSourceKey] = React.useState<string>(CHANNEL_SOURCES[0].key);
  const [subSource, setSubSource] = React.useState('');
  const [externalRef, setExternalRef] = React.useState('');
  const [origins, setOrigins] = React.useState('');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();
  const appOrigin = React.useSyncExternalStore(noopSubscribe, () => window.location.origin, () => '');
  const router = useRouter();
  const def = CHANNEL_SOURCES.find((s) => s.key === sourceKey)!;
  const isEmbed = sourceKey === 'website_embed';

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseOrigins(origins);
    if (isEmbed && parsed.bad.length) {
      setErrors({ allowedOrigins: [`Not a website address: ${parsed.bad.join(', ')}`] });
      return;
    }
    start(async () => {
      const res = await addChannel({
        campaignId: c.id,
        sourceKey,
        subSource: subSource || null,
        externalRef: isEmbed ? null : externalRef || null,
        allowedOrigins: isEmbed ? parsed.ok : undefined,
      });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setErrors({});
      setSubSource('');
      setExternalRef('');
      setOrigins('');
      setC((x) => x && {
        ...x,
        channels: [...x.channels, { id: res.data.id, sourceKey, sourceName: def.label, subSource: subSource || null, externalRef: res.data.externalRef, allowedOrigins: isEmbed ? parsed.ok : [], isActive: true }],
      });
      toast.success(`${def.label} added`);
      router.refresh();
    });
  };

  return (
    <Section title="Input channels" description="Where leads for this campaign come from. Portal and ad channels match incoming leads by their form or account id. An embedded form gives you a snippet for any website.">
      <EntryList
        items={c.channels}
        testid="campaign-channels"
        empty="No channel yet."
        render={(ch) => (
          <div className="flex w-full flex-col gap-2" data-testid="campaign-channel">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{CHANNEL_SOURCES.find((s) => s.key === ch.sourceKey)?.label ?? ch.sourceName}</span>
              {ch.subSource ? <span className="text-ui-sm text-fg-muted">{ch.subSource}</span> : null}
              {ch.externalRef ? <span className="font-mono text-caption text-fg-muted" data-testid="channel-ref">{ch.externalRef}</span> : null}
              <span className="flex-1" />
              {canEdit ? (
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${ch.sourceName}`} onClick={() => {
                  const before = c.channels;
                  return removeEntry('channel', ch.id, ch.sourceName,
                    () => setC((x) => x && { ...x, channels: x.channels.filter((e) => e.id !== ch.id) }),
                    () => setC((x) => x && { ...x, channels: before }));
                }}>
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </div>
            {ch.sourceKey === 'website_embed' && ch.externalRef ? (
              <>
                <div className="flex items-start gap-2">
                  <pre className="min-w-0 flex-1 overflow-x-auto rounded-sm border border-border bg-neutral-50 p-2 font-mono text-caption dark:bg-surface-raised" data-testid="embed-snippet">
                    {embedSnippet(appOrigin, ch.externalRef)}
                  </pre>
                  <CopyButton text={embedSnippet(appOrigin, ch.externalRef)} label="Copy embed snippet" />
                </div>
                <OriginsEditor channelId={ch.id} initial={ch.allowedOrigins} canEdit={canEdit} />
              </>
            ) : null}
          </div>
        )}
      />
      {canEdit ? (
        <form onSubmit={add} className="grid gap-3 rounded-md border border-border p-4 md:grid-cols-2" aria-label="Add input channel">
          <Field id="ch-source" label="Channel">
            <NativeSelect id="ch-source" value={sourceKey} onChange={(e) => setSourceKey(e.target.value)}>
              {CHANNEL_SOURCES.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="ch-sub" label="Detail (optional)" hint="Ad set, placement or page" error={errors.subSource}>
            <Input id="ch-sub" value={subSource} onChange={(e) => setSubSource(e.target.value)} />
          </Field>
          {isEmbed ? (
            <Field id="ch-origins" label="Websites allowed to post" hint="One per line. The form key is generated for you." error={errors.allowedOrigins} className="md:col-span-2">
              <Textarea id="ch-origins" rows={2} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://www.example.com" />
            </Field>
          ) : (
            <Field id="ch-ref" label={def.refLabel} error={errors.externalRef} className="md:col-span-2">
              <Input id="ch-ref" value={externalRef} onChange={(e) => setExternalRef(e.target.value)} />
            </Field>
          )}
          <div className="md:col-span-2">
            <Button type="submit" disabled={pending}>Add channel</Button>
          </div>
        </form>
      ) : null}
    </Section>
  );
}

/* Step 5 */

function SmsStep({ c, setC, canEdit, removeEntry }: StepProps) {
  const [shortCode, setShortCode] = React.useState('56161');
  const [keyword, setKeyword] = React.useState('');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pending, start] = React.useTransition();
  const router = useRouter();

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await addShortCode({ campaignId: c.id, shortCode, keyword });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setErrors({});
      setKeyword('');
      setC((x) => x && { ...x, shortCodes: [...x.shortCodes, { id: res.data.id, shortCode, keyword: keyword.trim().toUpperCase(), isActive: true }] });
      toast.success('Keyword added');
      router.refresh();
    });
  };

  return (
    <Section title="SMS short codes" description="People text a keyword to a short code from a print ad or hoarding and get a call back. Short codes are simulated until an SMS provider is connected.">
      <EntryList
        items={c.shortCodes}
        testid="short-codes"
        empty="No keyword yet."
        render={(s) => (
          <>
            <span className="min-w-0 flex-1">
              SMS <strong className="font-mono">{s.keyword}</strong> to <strong className="font-mono">{s.shortCode}</strong>
            </span>
            {canEdit ? (
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${s.keyword}`} onClick={() => {
                const before = c.shortCodes;
                return removeEntry('short_code', s.id, s.keyword,
                  () => setC((x) => x && { ...x, shortCodes: x.shortCodes.filter((e) => e.id !== s.id) }),
                  () => setC((x) => x && { ...x, shortCodes: before }));
              }}>
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </>
        )}
      />
      {canEdit ? (
        <form onSubmit={add} className="grid gap-3 rounded-md border border-border p-4 md:grid-cols-[1fr_1fr_auto] md:items-end" aria-label="Add SMS keyword">
          <Field id="sc-code" label="Short code" error={errors.shortCode}>
            <Input id="sc-code" inputMode="numeric" value={shortCode} onChange={(e) => setShortCode(e.target.value)} />
          </Field>
          <Field id="sc-kw" label="Keyword" error={errors.keyword}>
            <Input id="sc-kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="LOKH" />
          </Field>
          <Button type="submit" disabled={pending}>Add keyword</Button>
        </form>
      ) : null}
    </Section>
  );
}

/* Step 6 */

function ReviewStep({ c, setC, canEdit }: Omit<StepProps, 'removeEntry'>) {
  const router = useRouter();
  const [base, setBase] = React.useState(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000/');
  const [content, setContent] = React.useState('');
  const [pending, start] = React.useTransition();
  let links: ReturnType<typeof presetLinks> = [];
  let baseError = '';
  try {
    links = presetLinks(base, c.code, content || null);
  } catch {
    baseError = 'Enter a full web address, for example https://www.example.com/rent';
  }

  const setStatus = (status: 'active' | 'paused' | 'ended' | 'draft') =>
    start(async () => {
      const prev = c.status;
      setC((x) => x && { ...x, status });
      const res = await setCampaignStatus({ id: c.id, status });
      if (!res.ok) {
        setC((x) => x && { ...x, status: prev });
        toast.error(res.error);
        return;
      }
      toast.success(status === 'active' ? 'Campaign is live' : `Campaign ${STATUS_LABEL[status].toLowerCase()}`);
      router.refresh();
    });

  const facts: [string, React.ReactNode][] = [
    ['Type', KIND_LABEL[c.kind]],
    ['Project', c.projectName ?? 'None'],
    ['Localities', c.localities.join(', ') || 'None'],
    ['Owner', c.ownerName ?? 'Not set'],
    ['Budget', c.budgetPaise ? formatINR(c.budgetPaise) : 'Not set'],
    ['Leads so far', String(c.leads)],
    ['Tracking emails', c.trackingEmails.map((e) => e.address).join(', ') || 'None'],
    ['Tracking numbers', c.trackingNumbers.map((n) => n.number).join(', ') || 'None'],
    ['Channels', c.channels.map((ch) => ch.sourceName).join(', ') || 'None'],
    ['SMS keywords', c.shortCodes.map((s) => `${s.keyword} to ${s.shortCode}`).join(', ') || 'None'],
  ];

  return (
    <Section title="Review and launch" description="Check the set up, copy tagged links for each channel, then make the campaign live.">
      <dl className="grid gap-x-6 gap-y-2 rounded-md border border-border bg-surface p-4 sm:grid-cols-[180px_1fr]" data-testid="campaign-review">
        {facts.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-ui-sm text-fg-muted">{k}</dt>
            <dd className="text-ui">{v}</dd>
          </React.Fragment>
        ))}
      </dl>

      <div className="flex flex-col gap-3">
        <h3 className="font-display text-h4 font-semibold">UTM links</h3>
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="utm-base" label="Landing page" error={baseError ? [baseError] : undefined}>
            <Input id="utm-base" value={base} onChange={(e) => setBase(e.target.value)} />
          </Field>
          <Field id="utm-content" label="Content tag (optional)" hint="Tells creatives apart, for example video_a">
            <Input id="utm-content" value={content} onChange={(e) => setContent(e.target.value)} />
          </Field>
        </div>
        <ul className="divide-y divide-border rounded-md border border-border bg-surface" data-testid="utm-links">
          {links.map(({ preset, url }) => (
            <li key={preset.key} className="flex items-start gap-2 px-4 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-ui-sm font-medium">{preset.label}</p>
                <p className="break-all font-mono text-caption text-fg-muted">{url}</p>
                <p className="text-caption text-fg-muted">{preset.hint}</p>
              </div>
              <CopyButton text={url} label={`Copy ${preset.label} link`} />
            </li>
          ))}
        </ul>
      </div>

      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          {c.status !== 'active' ? (
            <Button onClick={() => setStatus('active')} disabled={pending}>{c.status === 'draft' ? 'Activate campaign' : 'Resume campaign'}</Button>
          ) : (
            <Button variant="secondary" onClick={() => setStatus('paused')} disabled={pending}>Pause</Button>
          )}
          {c.status !== 'ended' && c.status !== 'draft' ? (
            <Button variant="secondary" onClick={() => setStatus('ended')} disabled={pending}>End campaign</Button>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
