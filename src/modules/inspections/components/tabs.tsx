// Server-rendered filter tabs (links), shared by the inspections, keys and maintenance pages.
import Link from 'next/link';
import { cn } from '@/lib/utils';

export function Tabs<T extends string>({ value, items, onHref }: { value: T; items: { id: T; label: string; count?: number }[]; onHref: (id: T) => string }) {
  return (
    <nav className="flex w-fit flex-wrap rounded-sm border border-border p-0.5 text-ui" aria-label="Filter">
      {items.map((i) => (
        <Link
          key={i.id}
          href={onHref(i.id)}
          aria-current={value === i.id ? 'page' : undefined}
          className={cn('rounded-xs px-3 py-1', value === i.id ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}
        >
          {i.label}
          {i.count !== undefined ? <span className="tnum ml-1 opacity-80">{i.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
