import type { Metadata } from 'next';
import Link from 'next/link';
import { READING } from '@/components/site/content/magazine-grid';
import { notFound } from 'next/navigation';
import { FaqList } from '@/components/site/content/faq-list';
import { ContentPage, DraftNote, Section } from '@/components/site/content/page-shell';
import { formatDate } from '@/lib/format';
import { faqJsonLd, type JsonLdObject } from '@/modules/site/seo';
import { siteUrl } from '@/modules/site/urls';
import { PostArticle } from '@/modules/cms/blog/components/post-article';
import { publicPost, publicPostSlugs } from '@/modules/cms/blog/queries';
import { GUIDES } from '../data';


export async function generateStaticParams() {
  const fromDb = (await publicPostSlugs('guide')).map((p) => p.slug).filter((s) => !GUIDES.some((g) => g.slug === s));
  return [...GUIDES.map((g) => g.slug), ...fromDb].map((slug) => ({ slug }));
}

export async function generateMetadata(props: PageProps<'/guides/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) {
    const p = await publicPost('guide', slug);
    if (!p) return {};
    return {
      title: p.seo.title || p.title,
      description: p.seo.description || p.excerpt || undefined,
      alternates: { canonical: p.seo.canonical || siteUrl(p.href) },
      ...(p.seo.noindex ? { robots: { index: false } } : {}),
    };
  }
  return { title: g.title, description: g.summary, alternates: { canonical: siteUrl(`/guides/${g.slug}`) } };
}

export default async function GuidePage(props: PageProps<'/guides/[slug]'>) {
  const { slug } = await props.params;
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) {
    const p = await publicPost('guide', slug);
    if (!p) notFound();
    return (
      <div className={READING}>
        <PostArticle post={p} />
      </div>
    );
  }
  const article: JsonLdObject = {
    '@context': 'https://schema.org', '@type': 'Article', headline: g.title, description: g.summary, dateModified: g.updated,
    url: siteUrl(`/guides/${g.slug}`), publisher: { '@type': 'Organization', name: 'Pranjal Properties' },
  };
  const howTo: JsonLdObject | null = g.steps?.length
    ? { '@context': 'https://schema.org', '@type': 'HowTo', name: g.title, step: g.steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.name, text: s.text })) }
    : null;
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Guides', path: '/guides' }, { name: g.title, path: `/guides/${g.slug}` }]}
      eyebrow={g.audience}
      title={g.title}
      tone="navy"
      intro={<><p>{g.summary}</p><p className="mt-2 text-ui-sm">Updated {formatDate(g.updated)}. General information, not legal advice.</p></>}
      jsonLd={[article, ...(howTo ? [howTo] : []), ...(g.faqs.length ? [faqJsonLd(g.faqs)] : [])]}
    >
      {g.status === 'draft_for_client_approval' ? <DraftNote>Draft for client approval. Pranjal Properties to confirm this matches how they work before publishing.</DraftNote> : null}
      {g.steps?.length ? (
        <Section id="steps" title="Step by step">
          <ol className="flex flex-col gap-3">
            {g.steps.map((s, i) => (
              <li key={s.name} className="step-light flex gap-4 rounded-2xl bg-white p-5 ring-1 ring-sand-line">
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy font-display font-bold text-white tabular-nums">{i + 1}</span>
                <div><p className="font-display text-h4 font-semibold text-ink">{s.name}</p><p className="mt-1 text-slate">{s.text}</p></div>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}
      {g.sections.map((s) => (
        <Section key={s.heading} title={s.heading}>
          {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
          {s.bullets ? <ul className="grid gap-2 sm:grid-cols-2">{s.bullets.map((b) => <li key={b} className="flex gap-3 rounded-2xl bg-ivory p-4 text-ui ring-1 ring-sand-line"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-crimson-600" />{b}</li>)}</ul> : null}
        </Section>
      ))}
      {g.faqs.length ? <Section id="faqs" title="Questions"><FaqList faqs={g.faqs} /></Section> : null}
      <p className="pt-6"><Link href="/contact" className="press inline-flex min-h-12 items-center rounded-full bg-navy px-6 text-ui font-bold text-white! no-underline hover:bg-navy-800">Ask us a question</Link></p>
    </ContentPage>
  );
}
