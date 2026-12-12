// Server renderer for builder pages (F12.1). Static blocks ship no client JS; the form block is the
// only island. Used by the public catch-all route and the editor's live preview.
import 'server-only';
import Link from 'next/link';
import { JsonLd } from '@/components/site/json-ld';
import { ListingCard } from '@/components/site/listing-card';
import { FaqList } from '@/components/site/content/faq-list';
import { waHref } from '@/components/site/site-header';
import { cn } from '@/lib/utils';
import { areaIndex } from '@/modules/site/content-queries';
import type { SiteOrg } from '@/modules/site/org';
import { featuredListings, latestRentals, newProjectListings } from '@/modules/site/search-queries';
import { faqJsonLd } from '@/modules/site/seo';
import { getPublicForm } from '../forms/public';
import { CmsForm } from '../forms/components/cms-form';
import { Markdown } from './markdown';
import type { Block } from './registry';

export interface RenderContext {
  org: SiteOrg;
  /** Editor preview: wraps blocks with ids so a click selects the block in the builder. */
  preview?: boolean;
  pagePath: string;
}

type P = Record<string, unknown>;
const s = (p: P, k: string): string => (typeof p[k] === 'string' ? (p[k] as string) : '');
const n = (p: P, k: string, d: number): number => (typeof p[k] === 'number' ? (p[k] as number) : d);
const list = <T,>(p: P, k: string): T[] => (Array.isArray(p[k]) ? (p[k] as T[]) : []);

function Container({ children, narrow, className }: { children: React.ReactNode; narrow?: boolean; className?: string }) {
  return <div className={cn('mx-auto w-full px-4 md:px-6', narrow ? 'max-w-3xl' : 'max-w-7xl', className)}>{children}</div>;
}

function Button({ href, children, tone = 'primary' }: { href: string; children: React.ReactNode; tone?: 'primary' | 'outline' }) {
  const external = /^https?:/i.test(href);
  const cls = cn(
    'inline-flex min-h-11 items-center justify-center rounded-md px-5 text-ui font-semibold focus-visible:shadow-focus focus-visible:outline-none',
    tone === 'primary' ? 'bg-primary text-white hover:bg-primary-hover' : 'border border-line bg-white text-ink hover:bg-neutral-50',
  );
  if (external || href.startsWith('tel:') || href.startsWith('mailto:')) {
    return <a href={href} className={cls} {...(external ? { rel: 'noopener nofollow' } : {})}>{children}</a>;
  }
  return <Link href={href} prefetch={false} className={cls}>{children}</Link>;
}

function Hero({ p, first }: { p: P; first: boolean }) {
  const Heading = first ? 'h1' : 'h2';
  const center = s(p, 'align') === 'center';
  const img = s(p, 'imageUrl');
  return (
    <section className={cn('py-12 md:py-20', s(p, 'tone') === 'brand' ? 'bg-brand-50' : 'bg-white')}>
      <Container className={cn(img && !center ? 'grid items-center gap-10 lg:grid-cols-2' : '', center && 'text-center')}>
        <div className={cn(center && 'mx-auto max-w-3xl')}>
          {s(p, 'eyebrow') ? <p className="text-ui-sm font-semibold uppercase tracking-wide text-brand-600">{s(p, 'eyebrow')}</p> : null}
          {s(p, 'heading') ? <Heading className="mt-2 font-display text-h1 font-extrabold text-ink md:text-display">{s(p, 'heading')}</Heading> : null}
          {s(p, 'subheading') ? <p className="mt-4 text-body-lg text-slate">{s(p, 'subheading')}</p> : null}
          {(s(p, 'ctaLabel') && s(p, 'ctaHref')) || (s(p, 'secondaryLabel') && s(p, 'secondaryHref')) ? (
            <div className={cn('mt-6 flex flex-wrap gap-3', center && 'justify-center')}>
              {s(p, 'ctaLabel') && s(p, 'ctaHref') ? <Button href={s(p, 'ctaHref')}>{s(p, 'ctaLabel')}</Button> : null}
              {s(p, 'secondaryLabel') && s(p, 'secondaryHref') ? <Button href={s(p, 'secondaryHref')} tone="outline">{s(p, 'secondaryLabel')}</Button> : null}
            </div>
          ) : null}
        </div>
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element -- editor-supplied URL (site path or media library); sizes unknown
          <img src={img} alt={s(p, 'imageAlt')} className={cn('w-full rounded-2xl object-cover', center ? 'mx-auto mt-10 max-w-4xl' : '')} style={{ aspectRatio: '4 / 3' }} fetchPriority={first ? 'high' : 'auto'} loading={first ? 'eager' : 'lazy'} decoding="async" />
        ) : null}
      </Container>
    </section>
  );
}

function SectionHeading({ text, href }: { text: string; href?: string }) {
  if (!text && !href) return null;
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      {text ? <h2 className="font-display text-h2 font-bold text-ink">{text}</h2> : <span />}
      {href ? <Link href={href} prefetch={false} className="text-ui font-semibold text-primary hover:underline">View all</Link> : null}
    </div>
  );
}

async function ListingGrid({ p }: { p: P }) {
  const limit = n(p, 'limit', 6);
  const source = s(p, 'source');
  const items = source === 'rent' ? await latestRentals(limit) : source === 'projects' ? await newProjectListings(limit) : await featuredListings(limit);
  return (
    <section className="py-10">
      <Container>
        <SectionHeading text={s(p, 'heading')} href={s(p, 'viewAllHref') || undefined} />
        {items.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.slice(0, limit).map((l) => <ListingCard key={l.id} listing={l} />)}</div>
        ) : (
          <p className="text-slate">New listings are on their way.</p>
        )}
      </Container>
    </section>
  );
}

async function AreaCards({ p }: { p: P }) {
  const areas = (await areaIndex()).filter((a) => a.hasGuide).slice(0, n(p, 'limit', 8));
  return (
    <section className="py-10">
      <Container>
        <SectionHeading text={s(p, 'heading')} href="/areas" />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {areas.map((a) => (
            <li key={a.slug}>
              <Link href={`/areas/${a.slug}`} prefetch={false} className="block h-full rounded-2xl border border-line p-5 hover:border-primary focus-visible:shadow-focus focus-visible:outline-none">
                <span className="font-semibold text-ink">{a.name}</span>
                <span className="mt-1 block text-ui-sm text-slate">{a.rentCount} to rent, {a.buyCount} to buy</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

async function FormBlock({ p, ctx }: { p: P; ctx: RenderContext }) {
  const form = s(p, 'formKey') ? await getPublicForm(s(p, 'formKey')) : null;
  return (
    <section className="py-10" id={form ? `form-${form.key}` : undefined}>
      <Container narrow>
        <div className="rounded-2xl border border-line bg-white p-6 shadow-xs md:p-8">
          {s(p, 'heading') ? <h2 className="font-display text-h2 font-bold text-ink">{s(p, 'heading')}</h2> : null}
          {s(p, 'intro') ? <p className="mt-2 text-slate">{s(p, 'intro')}</p> : null}
          {form ? (
            <div className="mt-6"><CmsForm form={form} pagePath={ctx.pagePath} disabled={ctx.preview} /></div>
          ) : (
            <p className="mt-4 text-slate">{ctx.preview ? 'Pick a form in the block settings.' : 'This form is not available right now. Please call or WhatsApp us.'}</p>
          )}
        </div>
      </Container>
    </section>
  );
}

function BlockView({ b, ctx, first }: { b: Block; ctx: RenderContext; first: boolean }) {
  const p = b.props as P;
  switch (b.type) {
    case 'hero':
      return <Hero p={p} first={first} />;
    case 'text':
      return (
        <section className="py-8">
          <Container narrow={s(p, 'width') !== 'wide'}>
            {s(p, 'heading') ? (first ? <h1 className="mb-4 font-display text-h1 font-extrabold text-ink">{s(p, 'heading')}</h1> : <h2 className="mb-4 font-display text-h2 font-bold text-ink">{s(p, 'heading')}</h2>) : null}
            <Markdown source={s(p, 'body')} />
          </Container>
        </section>
      );
    case 'image':
      return s(p, 'src') ? (
        <figure className="py-8">
          <Container>
            {/* eslint-disable-next-line @next/next/no-img-element -- editor-supplied URL */}
            <img src={s(p, 'src')} alt={s(p, 'alt')} loading={first ? 'eager' : 'lazy'} decoding="async" className="w-full rounded-2xl object-cover" style={{ aspectRatio: s(p, 'aspect').replace('/', ' / ') }} />
            {s(p, 'caption') ? <figcaption className="mt-2 text-ui-sm text-slate">{s(p, 'caption')}</figcaption> : null}
          </Container>
        </figure>
      ) : null;
    case 'cta': {
      const href = p.whatsapp && ctx.org.whatsapp ? waHref(ctx.org.whatsapp) : s(p, 'buttonHref');
      return (
        <section className="py-10">
          <Container>
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-brand-50 p-6 md:flex-row md:items-center md:p-8">
              <div>
                {s(p, 'heading') ? <h2 className="font-display text-h2 font-bold text-ink">{s(p, 'heading')}</h2> : null}
                {s(p, 'body') ? <p className="mt-1 text-slate">{s(p, 'body')}</p> : null}
              </div>
              {href && s(p, 'buttonLabel') ? <Button href={href}>{s(p, 'buttonLabel')}</Button> : null}
            </div>
          </Container>
        </section>
      );
    }
    case 'faq': {
      const faqs = list<{ q: string; a: string }>(p, 'items').filter((f) => f.q && f.a);
      if (!faqs.length) return null;
      return (
        <section className="py-10">
          <Container narrow>
            {!ctx.preview ? <JsonLd data={faqJsonLd(faqs)} /> : null}
            <SectionHeading text={s(p, 'heading')} />
            <FaqList faqs={faqs} />
          </Container>
        </section>
      );
    }
    case 'stats': {
      const items = list<{ value: string; label: string }>(p, 'items').filter((i) => i.value);
      if (!items.length) return null;
      return (
        <section className="py-10">
          <Container>
            <SectionHeading text={s(p, 'heading')} />
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              {items.map((i, k) => (
                <div key={k} className="rounded-2xl border border-line p-5">
                  <dt className="text-ui-sm text-slate">{i.label}</dt>
                  <dd className="mt-1 font-display text-h1 font-extrabold text-ink tabular-nums">{i.value}</dd>
                </div>
              ))}
            </dl>
          </Container>
        </section>
      );
    }
    case 'listing_grid':
      return <ListingGrid p={p} />;
    case 'area_cards':
      return <AreaCards p={p} />;
    case 'form':
      return <FormBlock p={p} ctx={ctx} />;
    case 'video': {
      const id = s(p, 'youtubeId');
      if (!id) return null;
      // Facade: a thumbnail link, so no third-party script loads until someone chooses to watch.
      return (
        <section className="py-8">
          <Container narrow>
            <a href={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`} target="_blank" rel="noopener nofollow" className="group relative block overflow-hidden rounded-2xl bg-ink" style={{ aspectRatio: '16 / 9' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail */}
              <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" decoding="async" className="size-full object-cover opacity-90 transition-opacity group-hover:opacity-100" />
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex size-16 items-center justify-center rounded-full bg-white/95 text-primary shadow-lg">
                  <svg viewBox="0 0 24 24" className="ml-1 size-7" aria-hidden fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
                </span>
              </span>
              <span className="sr-only">Play video: {s(p, 'title') || 'video'} (opens YouTube)</span>
            </a>
            {s(p, 'title') ? <p className="mt-2 text-ui-sm text-slate">{s(p, 'title')}</p> : null}
          </Container>
        </section>
      );
    }
    case 'spacer': {
      const size = s(p, 'size');
      return (
        <div className={cn(size === 'sm' ? 'py-3' : size === 'lg' ? 'py-12' : 'py-6')} aria-hidden>
          {p.divider ? <Container><hr className="border-line" /></Container> : null}
        </div>
      );
    }
  }
}

export function BlockRenderer({ blocks, ctx }: { blocks: Block[]; ctx: RenderContext }) {
  return (
    <>
      {blocks.map((b, i) =>
        ctx.preview ? (
          <div key={b.id} data-block-id={b.id} className="relative outline-offset-[-2px] hover:outline-2 hover:outline-dashed hover:outline-primary/60 data-[selected=true]:outline-2 data-[selected=true]:outline-primary">
            <BlockView b={b} ctx={ctx} first={i === 0} />
          </div>
        ) : (
          <BlockView key={b.id} b={b} ctx={ctx} first={i === 0} />
        ),
      )}
    </>
  );
}
