'use client';
// New lead form: contact, dedupe-as-you-type (150 ms debounce), requirement card, source and consent.
// Opens as a sheet from quick add and Cmd+K "New lead" (/app/leads?new=1), and as a page at /app/leads/new.
import * as React from 'react';
import Link from 'next/link';
import { AlertTriangle, ExternalLink, RotateCcw, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { formatPhone, formatRelative, parseINR } from '@/lib/format';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { checkDuplicates, createLead, reEngageLead, type CreateLeadResult, type DuplicateHit } from '../actions';
import type { LeadListOptions } from '../list-types';
import {
  FINANCING, FINANCING_LABEL, FURNISHING_LABEL, FURNISHINGS, MANUAL_SOURCES, phoneDigits, POSSESSION_LABEL, POSSESSIONS, PURPOSE_LABEL, PURPOSES,
  type NewLeadInput,
} from '../schema';

type Intent = 'buy' | 'rent' | 'lease';
interface Draft {
  name: string;
  phone: string;
  email: string;
  source: string;
  subSource: string;
  campaignId: string;
  ownerUserId: string;
  note: string;
  consent: boolean;
  intent: Intent;
  segment: 'residential' | 'commercial';
  bhk: string;
  carpetMin: string;
  carpetMax: string;
  budgetMin: string;
  budgetMax: string;
  rent: string;
  deposit: string;
  microMarketIds: string[];
  possession: string;
  furnishing: string[];
  parking: string;
  purpose: string;
  financing: string;
  preapproved: boolean;
}

const blank = (): Draft => ({
  name: '', phone: '', email: '', source: 'walk_in', subSource: '', campaignId: '', ownerUserId: '', note: '', consent: false,
  intent: 'buy', segment: 'residential', bhk: '', carpetMin: '', carpetMax: '', budgetMin: '', budgetMax: '', rent: '', deposit: '',
  microMarketIds: [], possession: '', furnishing: [], parking: '', purpose: '', financing: '', preapproved: false,
});

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const money = (s: string) => (s.trim() === '' ? null : parseINR(s));
const showPhone = (p: string | null) => (p ? (/^\+91\d{10}$/.test(p) ? formatPhone(p) : p) : null);
const MATCH_LABEL: Record<string, string> = { phone: 'Same mobile', phone_partial: 'Similar mobile', email: 'Same email', name: 'Similar name' };

function toInput(d: Draft): NewLeadInput {
  const rentish = d.intent !== 'buy';
  const bhk = num(d.bhk);
  return {
    name: d.name,
    phone: d.phone,
    email: d.email,
    source: d.source,
    subSource: d.subSource || undefined,
    campaignId: d.campaignId || undefined,
    ownerUserId: d.ownerUserId || undefined,
    note: d.note || undefined,
    consent: d.consent as true,
    requirement: {
      intent: d.intent,
      segment: d.segment,
      bhkMin: bhk === null ? null : Math.floor(bhk),
      bhkMax: bhk === null ? null : bhk >= 5 ? 20 : bhk,
      carpetMinSqft: num(d.carpetMin),
      carpetMaxSqft: num(d.carpetMax),
      budgetMinPaise: rentish ? null : money(d.budgetMin),
      budgetMaxPaise: rentish ? null : money(d.budgetMax),
      rentMaxPaise: rentish ? money(d.rent) : null,
      depositMaxPaise: rentish ? money(d.deposit) : null,
      microMarketIds: d.microMarketIds,
      possession: (d.possession || null) as NewLeadInput['requirement']['possession'],
      furnishing: d.furnishing as NewLeadInput['requirement']['furnishing'],
      parkingRequired: num(d.parking),
      purpose: (d.purpose || null) as NewLeadInput['requirement']['purpose'],
      financing: (d.financing || null) as NewLeadInput['requirement']['financing'],
      loanPreapproved: d.intent === 'buy' ? d.preapproved : null,
    },
  };
}

/** Debounced duplicate lookup. Exported for reuse (walk-ins, quick add). */
export function useDuplicateCheck(phone: string, email: string, name: string, delay = 150) {
  const [hits, setHits] = React.useState<DuplicateHit[]>([]);
  const [checking, setChecking] = React.useState(false);
  const seq = React.useRef(0);
  const digits = phoneDigits(phone);
  const pPhone = digits.length >= 6 ? phone : undefined;
  const pEmail = /.+@.+\..+/.test(email) ? email : undefined;
  const pName = name.trim().length >= 4 ? name : undefined;
  const active = !!(pPhone || pEmail || pName);
  React.useEffect(() => {
    if (!pPhone && !pEmail && !pName) return;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setChecking(true);
      try {
        const r = await checkDuplicates({ phone: pPhone, email: pEmail, name: pName });
        if (my === seq.current) setHits(r);
      } catch {
        // Lookup is a hint; never block the form on it.
      } finally {
        if (my === seq.current) setChecking(false);
      }
    }, delay);
    return () => clearTimeout(t);
  }, [pPhone, pEmail, pName, delay]);
  return { hits: active ? hits : [], checking: active && checking, clear: () => setHits([]) };
}

function DuplicateCard({ hits, onReEngaged }: { hits: DuplicateHit[]; onReEngaged: (r: { leadId: string; leadCode: string }) => void }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!hits.length) return null;
  const strong = hits.some((h) => h.score >= 100);
  return (
    <section
      aria-live="polite"
      data-testid="duplicate-card"
      className={strong ? 'rounded-md border border-warning/40 bg-warning/5 p-3' : 'rounded-md border border-border bg-neutral-50 p-3 dark:bg-surface-raised'}
    >
      <p className="mb-2 flex items-center gap-2 text-ui-sm font-medium">
        <AlertTriangle aria-hidden className="size-4 text-warning-text" />
        {strong ? 'This person is already in the CRM' : 'Possible match'}
      </p>
      <ul className="flex flex-col gap-2">
        {hits.slice(0, 3).map((h) => (
          <li key={h.contactId} className="rounded-sm border border-border bg-surface p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{h.name}</span>
              {h.matchedOn.map((m) => (
                <Badge key={m} variant={m === 'phone' || m === 'email' ? 'warning' : 'neutral'}>{MATCH_LABEL[m] ?? m}</Badge>
              ))}
            </div>
            <p className="mt-0.5 text-ui-sm text-fg-muted">{[showPhone(h.phone), h.email].filter(Boolean).join(' · ')}</p>
            {h.lead ? (
              <p className="mt-1 text-ui-sm">
                {h.lead.code} · {h.lead.stageName} · {h.lead.ownerName ?? 'No owner'}
                {h.lead.lastActivityAt ? ` · last activity ${formatRelative(h.lead.lastActivityAt)}` : ''}
                {h.lead.reEngagedCount ? ` · re-engaged ${h.lead.reEngagedCount}x` : ''}
              </p>
            ) : (
              <p className="mt-1 text-ui-sm text-fg-muted">Contact only, no lead yet. Saving adds a lead to this contact.</p>
            )}
            {h.lead ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {h.lead.canOpen ? (
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={`/app/leads/${h.lead.id}`}>
                      <ExternalLink aria-hidden /> View existing lead
                    </Link>
                  </Button>
                ) : (
                  <Badge variant="neutral">View existing lead: owned by another team</Badge>
                )}
                <Button
                  size="sm"
                  variant="subtle"
                  disabled={busy === h.lead.id}
                  onClick={async () => {
                    const l = h.lead!;
                    setBusy(l.id);
                    const r = await reEngageLead({ leadId: l.id });
                    setBusy(null);
                    if (!r.ok) return toast.error(r.error);
                    toast.success(`${l.code} re-engaged. The owner has been told.`);
                    onReEngaged({ leadId: r.data.leadId, leadCode: r.data.leadCode });
                  }}
                >
                  <RotateCcw aria-hidden /> Re-engage
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface NewLeadFormProps {
  options: Pick<LeadListOptions, 'owners' | 'microMarkets' | 'campaigns'>;
  canAssign: boolean;
  onDone?: (r: CreateLeadResult | { leadId: string; leadCode: string; reEngaged: true }) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}

export function NewLeadForm({ options, canAssign, onDone, onCancel, autoFocus = true }: NewLeadFormProps) {
  const [d, setD] = React.useState<Draft>(blank);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { hits } = useDuplicateCheck(d.phone, d.email, d.name);
  const rentish = d.intent !== 'buy';
  const err = (k: string) => errors[k] ?? errors[`requirement.${k}`];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    const r = await createLead(toInput(d));
    setBusy(false);
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      toast.error(r.error);
      return;
    }
    toast.success(r.data.isNew ? `Lead ${r.data.leadCode} added` : `${r.data.leadCode} already existed and was re-engaged`);
    setD(blank());
    onDone?.(r.data);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" aria-label="New lead" noValidate>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="nl-phone" label="Mobile" error={err('phone')} hint="10 digits. +91 is added for you.">
          <Input id="nl-phone" name="phone" inputMode="tel" autoComplete="off" autoFocus={autoFocus} value={d.phone} onChange={(e) => set('phone', e.target.value)} aria-invalid={!!err('phone')} />
        </Field>
        <Field id="nl-name" label="Name" error={err('name')}>
          <Input id="nl-name" name="name" autoComplete="off" value={d.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!err('name')} />
        </Field>
        <Field id="nl-email" label="Email (optional)" error={err('email')} className="sm:col-span-2">
          <Input id="nl-email" name="email" type="email" autoComplete="off" value={d.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
      </section>

      <DuplicateCard hits={hits} onReEngaged={(r) => onDone?.({ ...r, reEngaged: true })} />

      <section className="flex flex-col gap-3 rounded-md border border-border p-3" aria-labelledby="nl-req">
        <h3 id="nl-req" className="text-ui font-semibold">Requirement</h3>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Looking to">
          {(['buy', 'rent', 'lease'] as const).map((i) => (
            <Button key={i} type="button" size="sm" variant={d.intent === i ? 'primary' : 'secondary'} role="radio" aria-checked={d.intent === i} onClick={() => set('intent', i)}>
              {i === 'buy' ? 'Buy' : i === 'rent' ? 'Rent' : 'Lease'}
            </Button>
          ))}
          <span className="mx-1 w-px self-stretch bg-border" aria-hidden />
          {(['residential', 'commercial'] as const).map((s) => (
            <Button key={s} type="button" size="sm" variant={d.segment === s ? 'subtle' : 'ghost'} role="radio" aria-checked={d.segment === s} onClick={() => set('segment', s)}>
              {s === 'residential' ? 'Residential' : 'Commercial'}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {d.segment === 'residential' ? (
            <Field id="nl-bhk" label="BHK">
              <NativeSelect id="nl-bhk" value={d.bhk} onChange={(e) => set('bhk', e.target.value)}>
                <option value="">Any</option>
                <option value="0.5">1 RK or studio</option>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} BHK</option>)}
                <option value="5">5 BHK or more</option>
              </NativeSelect>
            </Field>
          ) : null}
          <Field id="nl-cmin" label="Carpet from (sq ft)" error={err('carpetMinSqft')}>
            <Input id="nl-cmin" inputMode="numeric" value={d.carpetMin} onChange={(e) => set('carpetMin', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field id="nl-cmax" label="Carpet to (sq ft)" error={err('carpetMaxSqft')}>
            <Input id="nl-cmax" inputMode="numeric" value={d.carpetMax} onChange={(e) => set('carpetMax', e.target.value.replace(/\D/g, ''))} />
          </Field>
          {rentish ? (
            <>
              <Field id="nl-rent" label="Rent up to (per month)" hint="e.g. 65000 or 65k">
                <Input id="nl-rent" value={d.rent} onChange={(e) => set('rent', e.target.value)} />
              </Field>
              <Field id="nl-dep" label="Deposit up to" hint="e.g. 3 L">
                <Input id="nl-dep" value={d.deposit} onChange={(e) => set('deposit', e.target.value)} />
              </Field>
            </>
          ) : (
            <>
              <Field id="nl-bmin" label="Budget from" hint="e.g. 1.2 Cr or 90 L">
                <Input id="nl-bmin" value={d.budgetMin} onChange={(e) => set('budgetMin', e.target.value)} />
              </Field>
              <Field id="nl-bmax" label="Budget up to" error={err('budgetMaxPaise')}>
                <Input id="nl-bmax" value={d.budgetMax} onChange={(e) => set('budgetMax', e.target.value)} />
              </Field>
            </>
          )}
          <Field id="nl-poss" label={rentish ? 'Move in' : 'Possession'}>
            <NativeSelect id="nl-poss" value={d.possession} onChange={(e) => set('possession', e.target.value)}>
              <option value="">Not sure</option>
              {POSSESSIONS.map((p) => <option key={p} value={p}>{POSSESSION_LABEL[p]}</option>)}
            </NativeSelect>
          </Field>
          <Field id="nl-park" label="Parking">
            <NativeSelect id="nl-park" value={d.parking} onChange={(e) => set('parking', e.target.value)}>
              <option value="">Not needed</option>
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n} car{n > 1 ? 's' : ''}</option>)}
            </NativeSelect>
          </Field>
          <Field id="nl-purpose" label="Purpose">
            <NativeSelect id="nl-purpose" value={d.purpose} onChange={(e) => set('purpose', e.target.value)}>
              <option value="">Not asked</option>
              {PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}
            </NativeSelect>
          </Field>
          {!rentish ? (
            <Field id="nl-fin" label="Financing">
              <NativeSelect id="nl-fin" value={d.financing} onChange={(e) => set('financing', e.target.value)}>
                <option value="">Not asked</option>
                {FINANCING.map((p) => <option key={p} value={p}>{FINANCING_LABEL[p]}</option>)}
              </NativeSelect>
            </Field>
          ) : null}
          {!rentish ? (
            <label className="flex items-center gap-2 self-end pb-2 text-ui">
              <input type="checkbox" className="size-4" checked={d.preapproved} onChange={(e) => set('preapproved', e.target.checked)} /> Loan pre-approved
            </label>
          ) : null}
        </div>
        <Field id="nl-mm" label="Localities">
          <CheckList id="nl-mm" options={options.microMarkets} value={d.microMarketIds} onChange={(v) => set('microMarketIds', v)} />
        </Field>
        <Field id="nl-furn" label="Furnishing">
          <CheckList
            id="nl-furn"
            options={FURNISHINGS.filter((f) => (d.segment === 'commercial' ? true : !['bare_shell', 'warm_shell', 'plug_and_play'].includes(f))).map((f) => ({ id: f, name: FURNISHING_LABEL[f] }))}
            value={d.furnishing}
            onChange={(v) => set('furnishing', v)}
          />
        </Field>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id="nl-src" label="Source" error={err('source')}>
          <NativeSelect id="nl-src" value={d.source} onChange={(e) => set('source', e.target.value)}>
            {MANUAL_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </NativeSelect>
        </Field>
        <Field id="nl-sub" label="Sub-source (optional)" hint="Event name, referrer, ad set">
          <Input id="nl-sub" value={d.subSource} onChange={(e) => set('subSource', e.target.value)} />
        </Field>
        {options.campaigns.length ? (
          <Field id="nl-camp" label="Campaign (optional)">
            <NativeSelect id="nl-camp" value={d.campaignId} onChange={(e) => set('campaignId', e.target.value)}>
              <option value="">None</option>
              {options.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </NativeSelect>
          </Field>
        ) : null}
        {canAssign ? (
          <Field id="nl-owner" label="Owner" hint="Leave on automatic to use routing rules">
            <NativeSelect id="nl-owner" value={d.ownerUserId} onChange={(e) => set('ownerUserId', e.target.value)}>
              <option value="">Automatic</option>
              {options.owners.filter((o) => o.isActive).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </NativeSelect>
          </Field>
        ) : null}
        <Field id="nl-note" label="Note (optional)" className="sm:col-span-2">
          <Textarea id="nl-note" rows={2} value={d.note} onChange={(e) => set('note', e.target.value)} />
        </Field>
      </section>

      <label className="flex items-start gap-2 text-ui">
        <input type="checkbox" className="mt-0.5 size-4" checked={d.consent} onChange={(e) => set('consent', e.target.checked)} aria-invalid={!!err('consent')} />
        <span>
          The person agreed to be contacted by call, WhatsApp and email about their requirement.
          {err('consent') ? <span role="alert" className="block text-ui-sm text-danger-text">{err('consent')![0]}</span> : null}
        </span>
      </label>

      <div className="flex justify-end gap-2">
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button> : null}
        <Button type="submit" disabled={busy}>
          <UserPlus aria-hidden /> {busy ? 'Saving' : 'Add lead'}
        </Button>
      </div>
    </form>
  );
}

export function NewLeadSheet({ open, onOpenChange, ...props }: NewLeadFormProps & { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>New lead</SheetTitle>
          <SheetDescription>Type the mobile first. We check for an existing record as you type.</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          {open ? <NewLeadForm {...props} onCancel={() => onOpenChange(false)} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
