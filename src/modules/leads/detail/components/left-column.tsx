'use client';
// Left column of the lead record: contact (masked phone with audited reveal), status facts, score, source and consent.
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, Flame, MessageCircle, Phone, Snowflake, Sun } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatPhone, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { revealLeadPhone, setLeadTemperature } from '../actions';
import type { LeadRecord } from '../types';
import { patchLead } from './use-lead';

export function Section({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('border-b border-neutral-100 px-4 py-3 last:border-0', className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-caption font-semibold uppercase tracking-wide text-fg-muted">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-ui">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children}</dd>
    </div>
  );
}

/** Revealed phones live only in component state: never cached, never persisted. */
export function useRevealedPhone(lead: LeadRecord) {
  const [state, setState] = React.useState<{ leadId: string; phone: string | null; whatsapp: string | null } | null>(null);
  const revealed = React.useMemo(() => (state && state.leadId === lead.id ? { phone: state.phone, whatsapp: state.whatsapp } : null), [state, lead.id]);
  const reveal = React.useCallback(async () => {
    if (revealed) return revealed;
    const res = await revealLeadPhone({ leadId: lead.id });
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    setState({ leadId: lead.id, ...res.data });
    return res.data;
  }, [lead.id, revealed]);
  return { revealed, reveal };
}

export function ContactCard({ lead, phone }: { lead: LeadRecord; phone: ReturnType<typeof useRevealedPhone> }) {
  const c = lead.contact;
  const shown = phone.revealed?.phone ? formatPhone(phone.revealed.phone) : c.phone;
  return (
    <Section title="Contact">
      <div className="mb-2">
        <p className="text-base font-semibold" data-testid="lead-contact-name">{c.fullName}</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {c.roles.map((r) => (
            <Badge key={r} variant="neutral" className="capitalize">{r.replace(/_/g, ' ')}</Badge>
          ))}
          {c.dnd && <Badge variant="warning">DND</Badge>}
          {c.doNotContact && <Badge variant="danger">Do not contact</Badge>}
        </div>
      </div>
      <dl>
        <Fact label="Phone">
          <span className="inline-flex items-center gap-1.5 tabular-nums" data-testid="lead-phone">
            {shown ?? 'Not captured'}
            {lead.canRevealPhone && !phone.revealed && (
              <button type="button" className="text-fg-muted hover:text-fg" aria-label="Reveal phone number" onClick={() => void phone.reveal()}>
                <Eye className="size-3.5" aria-hidden />
              </button>
            )}
          </span>
        </Fact>
        {c.email && <Fact label="Email">{c.email}</Fact>}
        {c.language && <Fact label="Language">{c.language.toUpperCase()}</Fact>}
      </dl>
      {phone.revealed?.phone && (
        <div className="mt-2 flex gap-2">
          <Button asChild size="sm" variant="secondary">
            <a href={`tel:${phone.revealed.phone}`}><Phone aria-hidden /> Call</a>
          </Button>
          <Button asChild size="sm" variant="secondary">
            <a href={`https://wa.me/${(phone.revealed.whatsapp ?? phone.revealed.phone).replace(/\D/g, '')}`} target="_blank" rel="noreferrer">
              <MessageCircle aria-hidden /> WhatsApp
            </a>
          </Button>
        </div>
      )}
    </Section>
  );
}

const TEMPS = [
  { key: 'hot', label: 'Hot', Icon: Flame, cls: 'text-danger-text' },
  { key: 'warm', label: 'Warm', Icon: Sun, cls: 'text-warning-text' },
  { key: 'cold', label: 'Cold', Icon: Snowflake, cls: 'text-info-text' },
] as const;

export function StatusCard({ lead, stageSlot }: { lead: LeadRecord; stageSlot?: React.ReactNode }) {
  const qc = useQueryClient();
  const setTemp = async (t: 'hot' | 'warm' | 'cold') => {
    if (t === lead.temperature) return;
    const prev = patchLead(qc, lead.id, (r) => ({ ...r, temperature: t }));
    const res = await setLeadTemperature({ leadId: lead.id, temperature: t });
    if (!res.ok) {
      if (prev) patchLead(qc, lead.id, () => prev);
      toast.error(res.error);
      return;
    }
    toast(`Marked ${t}`, {
      action: { label: 'Undo', onClick: () => { patchLead(qc, lead.id, (r) => ({ ...r, temperature: res.data.previous })); void setLeadTemperature({ leadId: lead.id, temperature: res.data.previous }); } },
    });
  };
  return (
    <Section title="Status">
      <dl>
        <Fact label="Stage">{stageSlot ?? lead.stage.name}</Fact>
        <Fact label="Owner">{lead.owner?.name ?? 'Unassigned'}</Fact>
        {lead.presales && <Fact label="Presales">{lead.presales.name}</Fact>}
        <Fact label="Pipeline">{lead.pipeline.name}</Fact>
        {lead.nextFollowUpAt && <Fact label="Next follow up">{formatRelative(lead.nextFollowUpAt)}</Fact>}
        {lead.lastActivityAt && <Fact label="Last activity">{formatRelative(lead.lastActivityAt)}</Fact>}
        <Fact label="Created">{formatDate(lead.createdAt)}</Fact>
        {lead.slaBreached && <Fact label="SLA"><Badge variant="danger">Breached</Badge></Fact>}
      </dl>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Temperature">
        {TEMPS.map(({ key, label, Icon, cls }) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={lead.temperature === key}
            disabled={!lead.canEdit}
            onClick={() => void setTemp(key)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1 text-xs font-medium',
              lead.temperature === key ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50',
            )}
          >
            <Icon className={cn('size-3.5', lead.temperature !== key && cls)} aria-hidden /> {label}
          </button>
        ))}
      </div>
    </Section>
  );
}

const FACTOR_LABELS: Record<string, string> = {
  source: 'Source quality', fit: 'Budget fit', engagement: 'Engagement (14 days)', recency: 'Recency', visits: 'Site visits',
  response: 'Response', status: 'Status',
};

export function ScoreCard({ lead }: { lead: LeadRecord }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Section
      title="Score"
      action={lead.scoreFactors.length > 0 ? (
        <button type="button" className="text-xs text-fg-muted hover:text-fg" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Hide' : 'Why?'}
        </button>
      ) : null}
    >
      <div className="flex items-center gap-3" data-testid="lead-score">
        <span className="text-2xl font-semibold tabular-nums">{lead.score}</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
          <div
            className={cn('h-full rounded-full', lead.score >= 70 ? 'bg-danger' : lead.score >= 40 ? 'bg-warning' : 'bg-info')}
            style={{ width: `${Math.max(2, Math.min(100, lead.score))}%` }}
          />
        </div>
      </div>
      {open && (
        <ul className="mt-2 space-y-1 text-xs" data-testid="score-factors">
          {lead.scoreFactors.map((f) => (
            <li key={f.factor} className="flex justify-between gap-2">
              <span className="text-fg-muted">{FACTOR_LABELS[f.factor] ?? f.factor}: {f.reason}</span>
              <span className="shrink-0 font-medium tabular-nums">{f.points >= 0 ? `+${f.points}` : f.points}</span>
            </li>
          ))}
          {lead.scoreAt && <li className="pt-1 text-fg-muted">Scored {formatRelative(lead.scoreAt)}</li>}
        </ul>
      )}
    </Section>
  );
}

export function SourceCard({ lead }: { lead: LeadRecord }) {
  const first = lead.utm.find((u) => u.touch === 'first') ?? lead.utm[0];
  const last = [...lead.utm].reverse().find((u) => u.touch === 'last') ?? (lead.utm.length > 1 ? lead.utm[lead.utm.length - 1] : undefined);
  const touch = (u: NonNullable<typeof first>) => [u.source, u.medium, u.campaign].filter(Boolean).join(' / ') || 'Direct';
  return (
    <Section title="Source">
      <dl>
        <Fact label="Source">{lead.source?.name ?? 'Unknown'}{lead.subSource ? ` (${lead.subSource})` : ''}</Fact>
        {lead.campaign && <Fact label="Campaign">{lead.campaign.name}</Fact>}
        {first && <Fact label="First touch">{touch(first)}</Fact>}
        {last && <Fact label="Last touch">{touch(last)}</Fact>}
      </dl>
    </Section>
  );
}

const PURPOSE_LABELS: Record<string, string> = {
  calls: 'Calls', whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email', marketing: 'Marketing', ai_calls: 'AI calls',
};

export function TagsConsentCard({ lead }: { lead: LeadRecord }) {
  return (
    <Section title="Tags and consent">
      {lead.tags.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {lead.tags.map((t) => (
            <Badge key={t.id} variant="neutral">{t.name}</Badge>
          ))}
        </div>
      ) : (
        <p className="mb-2 text-xs text-fg-muted">No tags</p>
      )}
      {lead.consents.length > 0 ? (
        <ul className="flex flex-wrap gap-1" data-testid="lead-consents">
          {lead.consents.map((c) => (
            <li key={c.purpose}>
              <Badge variant={c.status === 'granted' ? 'success' : 'danger'} title={`${c.status} via ${c.source}, ${formatDate(c.at)}`}>
                {PURPOSE_LABELS[c.purpose] ?? c.purpose}: {c.status === 'granted' ? 'Yes' : 'No'}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-fg-muted">No consent recorded</p>
      )}
    </Section>
  );
}
