import Link from 'next/link';
import { publicCategories } from '../queries';

export async function CategoryNav({ current }: { current?: string }) {
  const cats = await publicCategories('blog');
  if (!cats.length) return null;
  const cls = (on: boolean) => `inline-block rounded-full border px-3 py-1 text-ui-sm ${on ? 'border-brand-600 bg-brand-600 text-white' : 'border-line text-ink hover:border-brand-600'}`;
  return (
    <nav aria-label="Categories" className="mb-8">
      <ul className="flex flex-wrap gap-2">
        <li><Link href="/blog" className={cls(!current)} aria-current={!current ? 'page' : undefined}>All posts</Link></li>
        {cats.map((c) => (
          <li key={c.slug}><Link href={`/blog/category/${c.slug}`} className={cls(current === c.slug)} aria-current={current === c.slug ? 'page' : undefined}>{c.name} ({c.count})</Link></li>
        ))}
      </ul>
    </nav>
  );
}
