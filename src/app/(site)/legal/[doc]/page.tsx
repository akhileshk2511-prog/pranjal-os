import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ContentPage, DraftNote, Section } from '@/components/site/content/page-shell';
import { siteUrl } from '@/modules/site/urls';
import { LEGAL_DOCS } from './docs';

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ doc: d.slug }));
}

export async function generateMetadata(props: PageProps<'/legal/[doc]'>): Promise<Metadata> {
  const { doc } = await props.params;
  const d = LEGAL_DOCS.find((x) => x.slug === doc);
  if (!d) return {};
  return { title: d.title, description: d.description, alternates: { canonical: siteUrl(`/legal/${d.slug}`) }, ...(d.noindex ? { robots: { index: false } } : {}) };
}

export default async function LegalPage(props: PageProps<'/legal/[doc]'>) {
  const { doc } = await props.params;
  const d = LEGAL_DOCS.find((x) => x.slug === doc);
  if (!d) notFound();
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: d.title, path: `/legal/${d.slug}` }]}
      eyebrow="Legal"
      title={d.title}
      jsonLd={[{ '@context': 'https://schema.org', '@type': 'WebPage', name: d.title, url: siteUrl(`/legal/${d.slug}`) }]}
    >
      <DraftNote>Draft, needs legal review. Text in [brackets] is to be confirmed before this site goes live.</DraftNote>
      <div className="mt-10 max-w-3xl">
        {d.sections.map((s) => (
          <Section key={s.heading} title={s.heading}>
            {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
            {s.bullets ? <ul className="list-disc space-y-2 pl-5 marker:text-crimson-600">{s.bullets.map((b) => <li key={b}>{b}</li>)}</ul> : null}
          </Section>
        ))}
      </div>
    </ContentPage>
  );
}
