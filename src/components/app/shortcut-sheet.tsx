'use client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { SHORTCUTS } from '@/lib/shortcuts/registry';

export function ShortcutTable() {
  const scopes = [...new Set(SHORTCUTS.map((s) => s.scope))];
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {scopes.map((scope) => (
        <section key={scope} aria-labelledby={`sc-${scope}`}>
          <h3 id={`sc-${scope}`} className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">
            {scope}
          </h3>
          <ul className="divide-y divide-border">
            {SHORTCUTS.filter((s) => s.scope === scope).map((s) => (
              <li key={`${scope}-${s.action}`} className="flex items-center justify-between gap-4 py-1.5 text-ui">
                <span>{s.action}</span>
                <span className="flex shrink-0 gap-1">
                  {s.keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function ShortcutSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Single-letter shortcuts are off while you are typing in a field.</DialogDescription>
        </DialogHeader>
        <ShortcutTable />
      </DialogContent>
    </Dialog>
  );
}
