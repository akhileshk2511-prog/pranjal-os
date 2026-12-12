'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { CheckList, Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import { createApiKey, revokeApiKey } from '@/modules/api-keys/actions';
import type { ApiKeyRow } from '@/modules/api-keys/queries';
import { API_SCOPES, SCOPE_LABEL, type ApiScope } from '@/modules/api-keys/service';
import { formatDate, formatRelative } from '@/lib/format';

const SCOPE_OPTIONS = API_SCOPES.map((s) => ({ id: s, name: SCOPE_LABEL[s] }));

export function ApiKeysClient({ keys: initial, canEdit }: { keys: ApiKeyRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [keys, setKeys] = React.useState(initial);
  const [seen, setSeen] = React.useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setKeys(initial);
  }
  const [creating, setCreating] = React.useState(false);
  const [name, setName] = React.useState('');
  const [scopes, setScopes] = React.useState<string[]>(['leads:write']);
  const [expires, setExpires] = React.useState('0');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [shownKey, setShownKey] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await createApiKey({ name, scopes: scopes as ApiScope[], expiresInDays: Number(expires) });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setCreating(false);
      setName('');
      setShownKey(res.data.key);
      router.refresh();
    });
  };

  const revoke = (k: ApiKeyRow) => {
    const before = keys;
    setKeys((ks) => ks.map((x) => (x.id === k.id ? { ...x, revokedAt: new Date().toISOString() } : x)));
    startTransition(async () => {
      const res = await revokeApiKey({ id: k.id });
      if (!res.ok) {
        setKeys(before);
        toast.error(res.error);
        return;
      }
      toast.success(`Revoked ${k.name}. Calls with this key now fail.`);
      router.refresh();
    });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied');
    } catch {
      toast.error('Copy failed. Select the key and copy it by hand.');
    }
  };

  const newButton = canEdit ? (
    <Button onClick={() => { setErrors({}); setCreating(true); }}>
      <Plus aria-hidden /> New API key
    </Button>
  ) : null;

  return (
    <>
      <BackToSettings />
      <PageHeader title="API keys" description="Keys for the public REST API. Each key is scoped, rate limited and every call is audited." actions={newButton} />
      <SettingsBody>
        {!canEdit ? <ReadOnlyNote /> : null}
        <p className="mb-4 text-ui-sm text-fg-muted">
          API reference: <a className="text-brand-700 underline dark:text-brand-300" href="/api/v1/openapi.json">/api/v1/openapi.json</a>
        </p>
        {keys.length === 0 ? (
          <EmptyState title="No API keys yet" description="Create a key to post leads from your website or another system." action={newButton ?? undefined} />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface" data-testid="api-key-list">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="api-key-row">
                <KeyRound className="size-4 text-fg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-fg">
                    {k.name} <span className="font-mono text-ui-sm text-fg-muted">pos_{k.prefix}_...</span>
                  </p>
                  <p className="flex flex-wrap gap-1.5 text-ui-sm text-fg-muted">
                    {k.scopes.map((s) => (
                      <Badge key={s} variant="neutral">{s}</Badge>
                    ))}
                    <span>Created {formatDate(k.createdAt)}</span>
                    <span suppressHydrationWarning>{k.lastUsedAt ? `Last used ${formatRelative(k.lastUsedAt)}` : 'Never used'}</span>
                    {k.expiresAt ? <span>Expires {formatDate(k.expiresAt)}</span> : null}
                  </p>
                </div>
                {k.revokedAt ? (
                  <Badge variant="danger">Revoked</Badge>
                ) : canEdit ? (
                  <Button variant="secondary" size="sm" onClick={() => revoke(k)} disabled={pending} aria-label={`Revoke ${k.name}`}>
                    Revoke
                  </Button>
                ) : (
                  <Badge variant="success">Active</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </SettingsBody>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>New API key</DialogTitle>
              <DialogDescription>The key is shown once after you create it. Store it in your other system right away.</DialogDescription>
            </DialogHeader>
            <Field id="key-name" label="Name" error={errors.name}>
              <Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Website form" autoFocus />
            </Field>
            <Field id="key-scopes" label="Scopes" error={errors.scopes}>
              <CheckList id="key-scopes" options={SCOPE_OPTIONS} value={scopes} onChange={setScopes} />
            </Field>
            <Field id="key-expiry" label="Expires" error={errors.expiresInDays}>
              <NativeSelect id="key-expiry" value={expires} onChange={(e) => setExpires(e.target.value)}>
                <option value="0">Never</option>
                <option value="30">In 30 days</option>
                <option value="90">In 90 days</option>
                <option value="365">In 1 year</option>
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" disabled={pending}>Create key</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={shownKey !== null} onOpenChange={(o) => !o && setShownKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your new key</DialogTitle>
            <DialogDescription>This is the only time the full key is shown. If you lose it, revoke it and create a new one.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-sm border border-border bg-neutral-50 p-2 font-mono text-ui-sm dark:bg-surface-raised" data-testid="new-api-key">
              {shownKey}
            </code>
            <Button variant="secondary" size="icon-sm" aria-label="Copy key" onClick={() => shownKey && copy(shownKey)}>
              <Copy aria-hidden />
            </Button>
          </div>
          <DialogFooter>
            <Button onClick={() => setShownKey(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
