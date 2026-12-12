'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Printer, Tablet } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/app/page-header';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatRelative } from '@/lib/format';
import { Field, NativeSelect, type FieldErrors } from '@/modules/admin/components/form-bits';
import { BackToSettings, ReadOnlyNote, SettingsBody } from '@/modules/admin/components/settings-ui';
import { createKioskDevice, newKioskPairingCode, revokeKioskDevice, type PairingInfo } from '../actions';
import type { KioskDeviceRow } from '../queries';

export function KioskSettings({ devices, branches, canEdit }: { devices: KioskDeviceRow[]; branches: { id: string; name: string; code: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [name, setName] = React.useState('Reception tablet');
  const [branchId, setBranchId] = React.useState(branches[0]?.id ?? '');
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [pairing, setPairing] = React.useState<(PairingInfo & { name: string }) | null>(null);
  const [pending, start] = React.useTransition();

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await createKioskDevice({ name, branchId: branchId || null });
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      setCreating(false);
      setPairing({ ...res.data, name });
      router.refresh();
    });
  };

  const repair = (d: KioskDeviceRow) =>
    start(async () => {
      const res = await newKioskPairingCode({ id: d.id });
      if (!res.ok) return void toast.error(res.error);
      setPairing({ ...res.data, name: d.name });
    });

  const revoke = (d: KioskDeviceRow) =>
    start(async () => {
      const res = await revokeKioskDevice({ id: d.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${d.name} removed. It stops working right away.`);
      router.refresh();
    });

  const add = canEdit ? (
    <Button onClick={() => { setErrors({}); setCreating(true); }} data-testid="kiosk-add">
      <Plus aria-hidden /> Add kiosk
    </Button>
  ) : null;

  return (
    <>
      <BackToSettings />
      <PageHeader title="Walk-in kiosk" description="A tablet at the front desk where visitors check themselves in. It can only add walk-ins, nothing else." actions={add} />
      <SettingsBody>
        {!canEdit ? <ReadOnlyNote /> : null}
        {devices.length === 0 ? (
          <EmptyState title="No kiosk yet" description="Add one, then open /kiosk on the tablet and enter the pairing code." action={add ?? undefined} />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface" data-testid="kiosk-list">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="kiosk-row">
                <Tablet className="size-4 text-fg-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-fg">{d.name}</p>
                  <p className="text-ui-sm text-fg-muted" suppressHydrationWarning>
                    {d.branchName ?? 'All branches'} · {d.lastUsedAt ? `Last seen ${formatRelative(d.lastUsedAt)}` : 'Not paired yet'}
                  </p>
                </div>
                {d.revokedAt ? (
                  <Badge variant="danger">Removed</Badge>
                ) : (
                  <>
                    <Badge variant={d.paired ? 'success' : 'warning'}>{d.paired ? 'Paired' : 'Waiting for pairing'}</Badge>
                    {canEdit ? (
                      <>
                        <Button size="sm" variant="secondary" disabled={pending} onClick={() => repair(d)}>
                          New pairing code
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => revoke(d)} aria-label={`Remove ${d.name}`}>
                          Remove
                        </Button>
                      </>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        <section className="mt-8" aria-labelledby="door-qr">
          <h2 id="door-qr" className="mb-2 font-display text-h4 font-bold text-fg">
            Door QR code
          </h2>
          <p className="mb-3 text-ui text-fg-muted">Print this and stick it at the entrance. Visitors scan it and check in on their own phone, no app needed.</p>
          <div className="flex flex-wrap gap-4">
            {branches.map((b) => (
              <figure key={b.id} className="flex flex-col items-center gap-2 rounded-md border border-border bg-white p-4" data-testid="door-qr-card">
                {/* eslint-disable-next-line @next/next/no-img-element -- server rendered SVG, printed as is */}
                <img src={`/api/kiosk/qr/${b.code.toLowerCase()}`} alt={`QR code for walk-in check-in at ${b.name}`} width={180} height={180} />
                <figcaption className="text-ui-sm text-neutral-700">
                  {b.name} · /kiosk/q/{b.code.toLowerCase()}
                </figcaption>
                <Button size="sm" variant="secondary" asChild>
                  <a href={`/api/kiosk/qr/${b.code.toLowerCase()}`} target="_blank" rel="noreferrer">
                    <Printer aria-hidden /> Open to print
                  </a>
                </Button>
              </figure>
            ))}
          </div>
        </section>
      </SettingsBody>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <form onSubmit={create} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Add a kiosk</DialogTitle>
              <DialogDescription>You get a pairing code that works once, for 15 minutes.</DialogDescription>
            </DialogHeader>
            <Field id="kiosk-name" label="Name" error={errors.name}>
              <Input id="kiosk-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </Field>
            <Field id="kiosk-branch" label="Branch" error={errors.branchId}>
              <NativeSelect id="kiosk-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending} data-testid="kiosk-create">
                Create pairing code
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={pairing !== null} onOpenChange={(o) => !o && setPairing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pair {pairing?.name}</DialogTitle>
            <DialogDescription>On the tablet, open /kiosk/pair and type this code, or scan the QR code with the tablet camera.</DialogDescription>
          </DialogHeader>
          {pairing ? (
            <div className="flex flex-col items-center gap-3">
              <code className="rounded-sm border border-border bg-neutral-50 px-4 py-2 font-mono text-h2 tracking-widest dark:bg-surface-raised" data-testid="kiosk-pairing-code">
                {pairing.code}
              </code>
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL from the server */}
              <img src={pairing.qr} alt="QR code that opens the pairing page with this code" width={200} height={200} />
              <p className="text-ui-sm text-fg-muted" suppressHydrationWarning>
                Expires {formatRelative(pairing.expiresAt)}
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setPairing(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
