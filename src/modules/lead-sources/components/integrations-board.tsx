'use client';
// Settings > Integrations: one card per lead provider with status, webhook URL, secret, 7 day stats
// and connect (mock) / disconnect / rotate actions.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Copy, Eye, EyeOff, KeyRound, Plug, PlugZap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { PROVIDER_BY_KEY, type ProviderKind } from '../providers';
import type { IntegrationsData, ProviderCard } from '../queries';
import { connectProvider, disconnectProvider, rotateSecret } from '../actions';

const GROUPS: { kind: ProviderKind[]; title: string; description: string }[] = [
  { kind: ['portal'], title: 'Property portals', description: 'Leads pushed by portals land in the CRM within seconds, deduped and routed.' },
  { kind: ['ads'], title: 'Ads lead forms', description: 'Meta and Google instant forms, with per form campaign mapping.' },
  { kind: ['email', 'whatsapp'], title: 'Email and WhatsApp', description: 'Portal lead emails to tracking addresses and click-to-WhatsApp ad leads.' },
];

function statusBadge(c: ProviderCard) {
  if (c.status === 'connected') return <Badge variant="success">{c.isLive ? 'Live' : 'Connected (mock)'}</Badge>;
  if (c.status === 'error') return <Badge variant="danger">Error</Badge>;
  if (c.status === 'disconnected') return <Badge variant="warning">Disconnected</Badge>;
  return <Badge>Not connected</Badge>;
}

function copy(text: string, what: string) {
  void navigator.clipboard?.writeText(text).then(() => toast.success(`${what} copied`));
}

function ProviderTile({ c, origin, canEdit, live }: { c: ProviderCard; origin: string; canEdit: boolean; live: boolean }) {
  const p = PROVIDER_BY_KEY[c.key];
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [show, setShow] = React.useState(false);
  const url = p.webhookPath ? `${origin}${p.webhookPath}` : null;
  const run = (fn: (i: { provider: string }) => Promise<{ ok: true } | { ok: false; error: string }>, ok: string) =>
    start(async () => {
      const r = await fn({ provider: c.key });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(ok);
        router.refresh();
      }
    });
  const s = c.stats7d;
  return (
    <Card data-testid={`integration-${c.key}`} className="flex flex-col">
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="text-ui font-semibold">{p.name}</CardTitle>
          <CardDescription className="mt-1 text-ui-sm">{p.blurb}</CardDescription>
        </div>
        {statusBadge(c)}
      </CardHeader>
      <CardContent className="space-y-2 text-ui-sm">
        <p className="text-fg-muted">
          Last 7 days: <span className="text-fg">{s.processed} leads</span>
          {s.duplicate ? `, ${s.duplicate} duplicates skipped` : ''}
          {s.failed ? <span className="text-danger-text">, {s.failed} failed</span> : ''}
          {s.ignored ? `, ${s.ignored} ignored` : ''}
        </p>
        {url ? (
          <div className="flex items-center gap-1">
            <code className="min-w-0 flex-1 truncate rounded-sm bg-neutral-50 px-2 py-1 text-ui-xs dark:bg-surface-raised" title={url}>{url}</code>
            <Button size="icon-sm" variant="ghost" aria-label={`Copy ${p.name} webhook URL`} onClick={() => copy(url, 'Webhook URL')}><Copy /></Button>
          </div>
        ) : null}
        <p className="text-ui-xs text-fg-muted">Verification: {p.verify}</p>
        {canEdit && c.secret ? (
          <div className="flex items-center gap-1">
            <code className="min-w-0 flex-1 truncate rounded-sm bg-neutral-50 px-2 py-1 text-ui-xs dark:bg-surface-raised">{show ? c.secret : '••••••••••••••••'}</code>
            <Button size="icon-sm" variant="ghost" aria-label={show ? 'Hide secret' : 'Show secret'} onClick={() => setShow((v) => !v)}>{show ? <EyeOff /> : <Eye />}</Button>
            <Button size="icon-sm" variant="ghost" aria-label="Copy secret" onClick={() => copy(c.secret!, 'Secret')}><Copy /></Button>
          </div>
        ) : null}
        {c.key === 'meta' && canEdit && c.verifyToken ? (
          <p className="text-ui-xs text-fg-muted">
            Verify token: <code className="break-all">{show ? c.verifyToken : '••••••••'}</code>
          </p>
        ) : null}
        {c.error ? <p className="text-ui-xs text-danger-text">{c.error}</p> : null}
      </CardContent>
      {canEdit ? (
        <CardFooter className="mt-auto flex flex-wrap gap-2">
          {c.status !== 'connected' ? (
            <Button size="sm" disabled={pending} onClick={() => run(connectProvider, `${p.name} connected${live ? '' : ' in mock mode'}`)}>
              <Plug /> {live ? 'Connect' : 'Connect (mock)'}
            </Button>
          ) : (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(disconnectProvider, `${p.name} disconnected`)}>
              <PlugZap /> Disconnect
            </Button>
          )}
          {c.status === 'connected' ? (
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(rotateSecret, 'New secret saved. Update it on the provider side.')}>
              <KeyRound /> Rotate secret
            </Button>
          ) : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}

export function IntegrationsBoard({ data, origin, canEdit }: { data: IntegrationsData; origin: string; canEdit: boolean }) {
  return (
    <div className="space-y-8">
      {!data.live ? (
        <p className="rounded-md border border-border bg-brand-50 px-3 py-2 text-ui-sm text-brand-700 dark:bg-surface-raised dark:text-fg" data-testid="mock-mode-note">
          Mock mode. LIVE_MODE is off, so nothing here talks to a real provider. Webhooks still work end to end with the secrets below, and the Playground fires clearly fake sample leads.
        </p>
      ) : null}
      {GROUPS.map((g) => (
        <section key={g.title} aria-labelledby={`grp-${g.title}`}>
          <h2 id={`grp-${g.title}`} className="font-display text-h4 font-semibold text-fg">{g.title}</h2>
          <p className="mb-3 text-ui-sm text-fg-muted">{g.description}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.cards.filter((c) => g.kind.includes(PROVIDER_BY_KEY[c.key].kind)).map((c) => (
              <ProviderTile key={c.key} c={c} origin={origin} canEdit={canEdit} live={data.live} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
