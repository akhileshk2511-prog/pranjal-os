'use client';
// Right-side record panel with tabs. Open state lives in the URL (?panel=<id>&tab=<tab>), so a panel is shareable and
// survives refresh. Callers render it with data they already hold (the list row), so it opens instantly; tabs that
// need more data fetch it lazily when first shown.
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

export function useDetailPanel(param = 'panel') {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const panelId = search.get(param);
  const tab = search.get('tab');

  const write = React.useCallback(
    (mutate: (p: URLSearchParams) => void) => {
      const p = new URLSearchParams(search.toString());
      mutate(p);
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, search],
  );

  const open = React.useCallback((id: string, nextTab?: string) => write((p) => {
    p.set(param, id);
    if (nextTab) p.set('tab', nextTab);
    else p.delete('tab');
  }), [write, param]);
  const close = React.useCallback(() => write((p) => {
    p.delete(param);
    p.delete('tab');
  }), [write, param]);
  const setTab = React.useCallback((t: string) => write((p) => p.set('tab', t)), [write]);

  return { panelId, tab, open, close, setTab };
}

export interface PanelTab {
  id: string;
  label: string;
  /** Rendered only once the tab is first selected (lazy). */
  content: React.ReactNode | (() => React.ReactNode);
  count?: number;
}

export function DetailPanel({
  open, onClose, title, subtitle, badges, actions, tabs, tab, onTabChange, className, children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  tabs?: PanelTab[];
  tab?: string | null;
  onTabChange?: (tab: string) => void;
  className?: string;
  /** Content when there are no tabs. */
  children?: React.ReactNode;
}) {
  const current = tab && tabs?.some((t) => t.id === tab) ? tab : tabs?.[0]?.id;
  // Tabs mount on first view and stay mounted (keeps their fetched data). Tracked during render, not in an effect.
  const [seen, setSeen] = React.useState<Set<string>>(() => new Set(current ? [current] : []));
  if (current && !seen.has(current)) setSeen(new Set(seen).add(current));

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className={cn('w-full gap-0 overflow-hidden p-0 sm:max-w-2xl', className)} aria-describedby={undefined}>
        <SheetHeader className="border-b border-border pr-12">
          <div className="flex flex-wrap items-center gap-2">{badges}</div>
          <SheetTitle className="truncate">{title}</SheetTitle>
          {subtitle ? <SheetDescription>{subtitle}</SheetDescription> : null}
          {actions ? <div className="mt-2 flex flex-wrap gap-2">{actions}</div> : null}
        </SheetHeader>
        {tabs?.length ? (
          <Tabs value={current} onValueChange={(t) => onTabChange?.(t)} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="mx-4 mt-3 w-auto justify-start overflow-x-auto">
              {tabs.map((t) => (
                <TabsTrigger key={t.id} value={t.id}>
                  {t.label}
                  {t.count !== undefined ? <span className="ml-1.5 text-caption text-fg-muted tabular-nums">{t.count}</span> : null}
                </TabsTrigger>
              ))}
            </TabsList>
            {tabs.map((t) => (
              <TabsContent key={t.id} value={t.id} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {seen.has(t.id) || t.id === current ? (typeof t.content === 'function' ? t.content() : t.content) : null}
              </TabsContent>
            ))}
          </Tabs>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Two-column facts grid for panel overview tabs. Rows with empty values are hidden. */
export function FactGrid({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  const shown = items.filter((i) => i.value !== null && i.value !== undefined && i.value !== '');
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
      {shown.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-caption text-fg-muted">{i.label}</dt>
          <dd className="truncate text-ui font-medium tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PanelSection({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-ui font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
