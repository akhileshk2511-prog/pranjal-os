import type { Metadata } from 'next';
import Link from 'next/link';
import { ContentPage } from '@/components/site/content/page-shell';
import { formatINRCompact } from '@/lib/format';
import { projectPage, projectSlugs } from '@/modules/site/content-queries';
import { siteUrl } from '@/modules/site/urls';
import { itemListJsonLd } from '@/modules/site/seo';

export const metadata: Metadata = {
  title: 'New project pages',
  description: 'Project pages for new launches we work with: configurations, prices, possession and MahaRERA details.',
  alternates: { canonical: siteUrl('/new-projects') },
};

export default async function ProjectsIndex() {
  const projects = (await Promise.all((await projectSlugs()).map((s) => projectPage(s)))).filter((p) => p !== null);
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Projects', path: '/projects' }]}
      eyebrow="New projects"
      title="Project pages"
      intro={<p>See <Link className="text-brand-600 underline" href="/new-projects">all new projects</Link> to search by area and budget.</p>}
      jsonLd={[itemListJsonLd(projects.map((p) => ({ href: `/projects/${p.slug}`, name: p.name })), 'Projects')]}
    >
      <ul className="grid gap-4 sm:grid-cols-2">
        {projects.map((p) => (
          <li key={p.slug}>
            <Link href={`/projects/${p.slug}`} className="block rounded-2xl border border-line p-5 hover:border-brand-600">
              <span className="block font-display text-h4 font-bold text-ink">{p.name}</span>
              <span className="mt-1 block text-ui-sm text-slate">{[p.localityName, p.developerName].filter(Boolean).join(', ')}</span>
              {p.priceFromPaise ? <span className="mt-2 block text-ui-sm font-medium text-brand-700">From {formatINRCompact(p.priceFromPaise)}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </ContentPage>
  );
}
