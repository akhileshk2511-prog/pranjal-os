'use client';
// Shown when someone opens a link for another of their portals (for example an owner who is also a tenant).
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { switchPortal } from '../auth/actions';
import { portalHome, type PortalKind } from '../auth/token';

const LABEL: Record<PortalKind, string> = { owner: 'owner', tenant: 'tenant', buyer: 'buyer', partner: 'partner' };

export function SwitchPrompt({ kind, current }: { kind: PortalKind; current: PortalKind }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-5">
      <h1 className="font-display text-h3 font-bold">Open your {LABEL[kind]} portal?</h1>
      <p className="text-ui text-fg-muted">You are signed in to your {LABEL[current]} portal. The same number also has a {LABEL[kind]} portal.</p>
      <Button size="lg" disabled={pending} onClick={() => start(async () => { const r = await switchPortal(kind); if (r.ok) router.replace(r.to); })}>
        Switch to {LABEL[kind]} portal
      </Button>
      <Button variant="secondary" size="lg" onClick={() => router.replace(portalHome(current))}>
        Stay here
      </Button>
    </main>
  );
}
