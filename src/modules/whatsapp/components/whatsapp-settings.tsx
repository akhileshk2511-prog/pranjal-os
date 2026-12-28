'use client';
// Settings, Integrations, WhatsApp: connect the business number, see that it works, and set up new leads and the bot.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Copy, Plug, PlugZap, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { formatRelative } from '@/lib/format';
import { Field, type FieldErrors } from '@/modules/admin/components/form-bits';
import { checkWhatsApp, connectWhatsApp, disconnectWhatsApp, saveWhatsAppBehaviour } from '../actions';
import type { WhatsAppSettings } from '../types';

const QUALITY: Record<string, { label: string; variant: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  GREEN: { label: 'High quality', variant: 'success' },
  YELLOW: { label: 'Medium quality', variant: 'warning' },
  RED: { label: 'Low quality', variant: 'danger' },
};

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-ui-sm font-medium">{label}</p>
      <div className="flex items-center gap-1">
        <code className="min-w-0 flex-1 truncate rounded-sm bg-neutral-50 px-2 py-1 text-ui-xs dark:bg-surface-raised" title={value}>
          {value}
        </code>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void navigator.clipboard?.writeText(value).then(() => toast.success(`${label} copied`))}>
          <Copy />
        </Button>
      </div>
    </div>
  );
}

export function WhatsAppSettingsPanel({ s, origin, canEdit }: { s: WhatsAppSettings; origin: string; canEdit: boolean }) {
  return (
    <div className="space-y-4" data-testid="whatsapp-settings">
      {!s.live ? (
        <p className="rounded-md border border-border bg-brand-50 px-3 py-2 text-ui-sm text-brand-700 dark:bg-surface-raised dark:text-fg">
          Messages are simulated because LIVE_MODE is off on the server. You can connect and check the number now. Nothing reaches a real phone until LIVE_MODE is on.
        </p>
      ) : null}
      <ConnectionCard s={s} canEdit={canEdit} />
      {s.verifyToken ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-ui font-semibold">Webhook</CardTitle>
            <CardDescription className="text-ui-sm">
              In your Meta app open WhatsApp, Configuration. Paste these two values, then subscribe to <strong>messages</strong> and <strong>message_template_status_update</strong>. Meta needs a public https address.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <CopyRow label="Callback URL" value={`${origin}${s.webhookPath}`} />
            <CopyRow label="Verify token" value={s.verifyToken} />
            <p className="text-caption text-fg-muted">{s.lastInboundAt ? `Last customer message: ${formatRelative(s.lastInboundAt)}` : 'No customer message has arrived from Meta yet.'}</p>
          </CardContent>
        </Card>
      ) : null}
      <BehaviourCard s={s} canEdit={canEdit && !s.fromEnv} />
    </div>
  );
}

function ConnectionCard({ s, canEdit }: { s: WhatsAppSettings; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [failed, setFailed] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(!s.connected);
  const quality = s.quality ? (QUALITY[s.quality] ?? { label: 'Quality not rated yet', variant: 'neutral' as const }) : null;

  function connect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim();
    start(async () => {
      const r = await connectWhatsApp({ phoneNumberId: get('phoneNumberId'), wabaId: get('wabaId'), token: get('token') || undefined, appSecret: get('appSecret') || undefined, pin: get('pin') });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        setFailed(r.error);
        return;
      }
      setErrors({});
      setFailed(null);
      setOpen(false);
      toast.success(`${r.data.displayPhone ?? 'Your number'} is connected`);
      router.refresh();
    });
  }
  const check = () =>
    start(async () => {
      const r = await checkWhatsApp({});
      if (!r.ok) toast.error(r.error);
      else if (r.data.ok) toast.success(r.data.message);
      else toast.error(r.data.message);
      router.refresh();
    });
  const disconnect = () =>
    start(async () => {
      const r = await disconnectWhatsApp({});
      if (!r.ok) return void toast.error(r.error);
      toast.success('WhatsApp disconnected. Your chats are kept.');
      setOpen(true);
      router.refresh();
    });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-ui font-semibold">{s.connected ? (s.displayPhone ?? 'WhatsApp number') : 'Connect your WhatsApp number'}</CardTitle>
          <CardDescription className="mt-1 text-ui-sm">
            {s.connected ? [s.verifiedName, s.fromEnv ? 'Connected through the server settings' : null].filter(Boolean).join('. ') || 'Meta WhatsApp Cloud API' : 'Uses the official WhatsApp Cloud API. The details come from your Meta app, WhatsApp, API Setup.'}
          </CardDescription>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          {quality && s.connected ? <Badge variant={quality.variant}>{quality.label}</Badge> : null}
          <Badge variant={s.connected ? (s.error ? 'danger' : 'success') : 'neutral'}>{s.connected ? (s.error ? 'Needs attention' : 'Connected') : 'Not connected'}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {s.error ? <p className="text-ui-sm text-danger-text">{s.error}</p> : null}
        {s.connected && canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={check}>
              <RefreshCw /> Check now
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen((v) => !v)}>
              {open ? 'Close' : 'Change details'}
            </Button>
            {!s.fromEnv ? (
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={disconnect}>
                <PlugZap /> Disconnect
              </Button>
            ) : null}
          </div>
        ) : null}
        {open && canEdit ? (
          <form onSubmit={connect} className="grid gap-4 sm:grid-cols-2" data-testid="whatsapp-connect-form">
            <Field id="wa-phone-id" label="Phone number ID" hint="A long number, not the phone number itself" error={errors.phoneNumberId}>
              <Input id="wa-phone-id" name="phoneNumberId" inputMode="numeric" defaultValue={s.phoneNumberId} required />
            </Field>
            <Field id="wa-waba-id" label="WhatsApp Business Account ID" error={errors.wabaId}>
              <Input id="wa-waba-id" name="wabaId" inputMode="numeric" defaultValue={s.wabaId} required />
            </Field>
            <Field id="wa-token" label="Permanent access token" hint={s.connected ? 'Leave empty to keep the saved one' : 'From a system user in Meta Business Settings'} error={errors.token}>
              <Input id="wa-token" name="token" type="password" autoComplete="off" required={!s.connected} />
            </Field>
            <Field id="wa-secret" label="App secret" hint={s.connected ? 'Leave empty to keep the saved one' : 'Meta app, App settings, Basic'} error={errors.appSecret}>
              <Input id="wa-secret" name="appSecret" type="password" autoComplete="off" required={!s.connected} />
            </Field>
            <Field id="wa-pin" label="Two-step PIN (new numbers only)" hint="Pick any 6 digits the first time and keep them" error={errors.pin}>
              <Input id="wa-pin" name="pin" inputMode="numeric" maxLength={6} autoComplete="off" />
            </Field>
            <div className="sm:col-span-2">
              {failed ? (
                <p role="alert" className="mb-2 text-ui-sm text-danger-text">
                  {failed}
                </p>
              ) : null}
              <Button type="submit" disabled={pending}>
                <Plug /> {pending ? 'Checking with Meta' : 'Check and connect'}
              </Button>
              <p className="mt-2 text-caption text-fg-muted">The token and secret are stored encrypted. Nothing is saved unless every check passes.</p>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function BehaviourCard({ s, canEdit }: { s: WhatsAppSettings; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [autoLead, setAutoLead] = React.useState(s.autoLead);
  const [bot, setBot] = React.useState(s.bot);

  const save = () =>
    start(async () => {
      const r = await saveWhatsAppBehaviour({ autoLead, bot });
      if (!r.ok) return void toast.error(r.error);
      toast.success(bot.enabled ? 'Saved. The bot is on.' : 'Saved. The bot is off.');
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-ui font-semibold">New leads and AI bot</CardTitle>
        <CardDescription className="text-ui-sm">The bot answers first questions from your published listings and the notes below, says it is automated, and hands over to a person.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-3">
          <Switch id="wa-autolead" checked={autoLead} onCheckedChange={setAutoLead} disabled={!canEdit} />
          <Label htmlFor="wa-autolead">Create a lead when someone new writes to us</Label>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="wa-bot" checked={bot.enabled} onCheckedChange={(enabled) => setBot({ ...bot, enabled })} disabled={!canEdit || (!s.aiReady && !bot.enabled)} data-testid="bot-switch" />
          <Label htmlFor="wa-bot">Let the AI bot answer first questions</Label>
        </div>
        {!s.aiReady ? <p className="text-ui-sm text-warning-text">Add the Claude API key (ANTHROPIC_API_KEY) on the server to use the bot.</p> : null}
        <Field id="wa-bot-notes" label="What the bot should know" hint="Office hours, address, brokerage, visit days. It hands over when the answer is not here or in a listing.">
          <Textarea id="wa-bot-notes" rows={5} maxLength={4000} value={bot.instructions} disabled={!canEdit} onChange={(e) => setBot({ ...bot, instructions: e.target.value })} />
        </Field>
        <Field id="wa-bot-max" label="Replies per chat in 24 hours" hint="After this many, a person takes over" className="max-w-56">
          <Input id="wa-bot-max" type="number" min={1} max={20} value={bot.maxReplies} disabled={!canEdit} onChange={(e) => setBot({ ...bot, maxReplies: Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
        </Field>
        {canEdit ? (
          <Button type="button" disabled={pending} onClick={save} data-testid="save-behaviour">
            Save
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
