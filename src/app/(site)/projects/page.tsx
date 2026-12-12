import type { Metadata } from 'next';
import Image from 'next/image';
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
        {projects.map((p, i) => {
          const img = p.units.find((u) => u.image)?.image ?? null;
          return (
            <li key={p.slug} className="reveal-scale" style={{ '--d': i % 2 } as React.CSSProperties}>
              <Link href={`/projects/${p.slug}`} className="lift group relative flex min-h-72 flex-col justify-end overflow-hidden rounded-3xl bg-navy p-6 text-white">
                <span aria-hidden className="absolute inset-0">
                  <Image src={img?.src ?? '/stock/exterior-tower.webp'} alt="" fill quality={60} sizes="(min-width: 640px) 50vw, 100vw" className="object-cover opacity-60 transition-transform duration-700 group-hover:scale-105" />
                  <span className="absolute inset-0 bg-gradient-to-t from-navy via-navy/60 to-transparent" />
                </span>
                <span className="relative">
                  {p.localityName ? <span className="eyebrow block text-brass">{p.localityName}</span> : null}
                  <span className="mt-2 block font-display text-h2 font-bold tracking-[-0.02em]">{p.name}</span>
                  {p.developerName ? <span className="mt-1 block text-ui-sm text-white/70">By {p.developerName}</span> : null}
                  <span className="mt-4 flex items-center justify-between gap-3">
                    {p.priceFromPaise ? <span className="rounded-full bg-white px-3 py-1.5 font-display text-ui font-bold text-crimson-600 tabular-nums">From {formatINRCompact(p.priceFromPaise)}</span> : <span />}
                    <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-white/15 transition-transform duration-500 group-hover:-rotate-45">
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </ContentPage>
  );
}
