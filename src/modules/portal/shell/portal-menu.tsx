'use client';
// Account menu in the portal header: switch portal (when the same phone has more than one) and sign out.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Repeat } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { signOutPortal, switchPortal } from '../auth/actions';
import type { PortalKind } from '../auth/token';

export function PortalMenu({ firstName, kind, others }: { firstName: string; kind: PortalKind; others: { kind: PortalKind; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" data-testid="portal-menu" disabled={pending} data-kind={kind}>
          Hi, {firstName}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        {others.length ? (
          <>
            <DropdownMenuLabel className="text-caption text-fg-muted">Switch to</DropdownMenuLabel>
            {others.map((o) => (
              <DropdownMenuItem
                key={o.kind}
                onSelect={() =>
                  start(async () => {
                    const r = await switchPortal(o.kind);
                    if (r.ok) router.push(r.to);
                  })
                }
              >
                <Repeat aria-hidden /> {o.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          data-testid="portal-sign-out"
          onSelect={() =>
            start(async () => {
              await signOutPortal();
              router.replace('/portal/login');
              router.refresh();
            })
          }
        >
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
