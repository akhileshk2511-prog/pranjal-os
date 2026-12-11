import Link from 'next/link';
import type { Crumb } from '@/modules/site/seo';

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-ui-sm text-slate">
      <ol className="flex flex-wrap items-center gap-1">
        {crumbs.map((c, i) => (
          <li key={c.path} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden>/</span>}
            {i === crumbs.length - 1 ? (
              <span aria-current="page" className="text-ink">{c.name}</span>
            ) : (
              <Link href={c.path} prefetch={false} className="hover:text-primary">{c.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
