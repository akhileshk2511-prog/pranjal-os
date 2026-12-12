'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Clock, Sparkles, Zap } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { PALETTE_ACTIONS } from '@/lib/shortcuts/registry';
import type { NavGroup } from './nav-config';
import { NAV_ICONS } from './nav-icons';

const RECENT_KEY = 'pos:recent';

interface Recent {
  label: string;
  href: string;
}

function readRecent(): Recent[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as Recent[]).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function pushRecent(r: Recent) {
  try {
    const next = [r, ...readRecent().filter((x) => x.href !== r.href)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: ignore
  }
}

/** Cmd/Ctrl+K. Opens instantly (no animation). Typed text can also be sent to Ask (plain-word record search). */
export function CommandPalette({
  open,
  onOpenChange,
  nav,
  actionIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nav: NavGroup[];
  actionIds: string[];
}) {
  const router = useRouter();
  // Read on open only; the palette is closed during server render, so localStorage is never touched there.
  const recent = React.useMemo(() => (open ? readRecent() : []), [open]);

  const actions = PALETTE_ACTIONS.filter((a) => actionIds.includes(a.id));
  const [query, setQuery] = React.useState('');
  const canAsk = actionIds.includes('ask');
  const asked = query.trim().slice(0, 300);

  const run = (label: string, href: string) => {
    pushRecent({ label, href });
    setQuery('');
    onOpenChange(false);
    router.push(href);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => { if (!o) setQuery(''); onOpenChange(o); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-neutral-900/40" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
        >
          <DialogPrimitive.Title className="sr-only">Command palette</DialogPrimitive.Title>
          <Command loop>
            <CommandInput placeholder="Search or type a command" autoFocus value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>{canAsk ? 'No matching action. Pick Ask below to search records.' : 'No matching action.'}</CommandEmpty>
              {canAsk && asked ? (
                <CommandGroup heading="Search records" forceMount>
                  <CommandItem forceMount value={`ask ${asked}`} onSelect={() => run(`Ask: ${asked}`, `/app/ask?q=${encodeURIComponent(asked)}`)} data-testid="palette-ask">
                    <Sparkles aria-hidden />
                    Ask: {asked}
                  </CommandItem>
                </CommandGroup>
              ) : null}
              {recent.length > 0 && (
                <CommandGroup heading="Recent">
                  {recent.map((r) => (
                    <CommandItem key={`recent-${r.href}`} value={`recent ${r.label}`} onSelect={() => run(r.label, r.href)}>
                      <Clock aria-hidden />
                      {r.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {actions.length > 0 && (
                <CommandGroup heading="Actions">
                  {actions.map((a) => (
                    <CommandItem
                      key={a.id}
                      value={`${a.label} ${(a.keywords ?? []).join(' ')}`}
                      onSelect={() => run(a.label, a.href)}
                    >
                      <Zap aria-hidden />
                      {a.label}
                      {a.keys ? (
                        <span className="ml-auto flex gap-1">
                          {a.keys.map((k) => (
                            <Kbd key={k}>{k}</Kbd>
                          ))}
                        </span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              <CommandSeparator />
              {nav.map((g) => (
                <CommandGroup key={g.id} heading={g.label}>
                  {g.items.map((item) => {
                    const Icon = NAV_ICONS[item.icon];
                    return (
                      <CommandItem
                        key={item.href}
                        value={`go ${item.label} ${g.label}`}
                        onSelect={() => run(item.label, item.href)}
                      >
                        <Icon aria-hidden />
                        {item.label}
                        {item.goKey ? (
                          <span className="ml-auto flex gap-1">
                            <Kbd>G</Kbd>
                            <Kbd>{item.goKey.toUpperCase()}</Kbd>
                          </span>
                        ) : null}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
