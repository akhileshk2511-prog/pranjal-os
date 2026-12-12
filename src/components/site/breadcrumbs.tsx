import Link from 'next/link';
import type { Crumb } from '@/modules/site/seo';

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-ui-sm text-slate">
      <ol className="flex flex-wrap items-center gap-1.5">
        {crumbs.map((c, i) => (
          <li key={c.path} className="flex items-center gap-1.5">
            {i > 0 && (
              <svg viewBox="0 0 24 24" aria-hidden className="size-3.5 text-neutral-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 6 6 6-6 6" />
              </svg>
            )}
            {i === crumbs.length - 1 ? (
              <span aria-current="page" className="font-medium text-ink">{c.name}</span>
            ) : (
              <Link href={c.path} prefetch={false} className="transition-colors hover:text-crimson-600">{c.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
