import Link from 'next/link';

export function LinkChips({ items, label }: { items: { href: string; label: string; count?: number }[]; label: string }) {
  if (!items.length) return null;
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} prefetch={false} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sand-line bg-white px-4 text-ui font-medium text-ink transition-colors duration-200 hover:border-navy hover:bg-navy hover:text-white [&:hover>span]:bg-white/15 [&:hover>span]:text-white">
              {i.label}
              {i.count != null ? <span className="rounded-full bg-sand px-1.5 py-0.5 text-caption tabular-nums text-slate">{i.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
