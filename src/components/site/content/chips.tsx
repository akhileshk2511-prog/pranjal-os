import Link from 'next/link';

export function LinkChips({ items, label }: { items: { href: string; label: string; count?: number }[]; label: string }) {
  if (!items.length) return null;
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-ui text-ink hover:border-brand-600 hover:text-brand-600">
              {i.label}
              {i.count != null ? <span className="tabular-nums text-slate">{i.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
