import Image from 'next/image';
import type * as React from 'react';
import { Breadcrumbs } from '@/components/site/breadcrumbs';
import { JsonLd } from '@/components/site/json-ld';
import { breadcrumbJsonLd, type Crumb, type JsonLdObject } from '@/modules/site/seo';

export interface HeroImage {
  src: string;
  alt?: string;
  /** CSS object-position, e.g. "50% 60%". */
  position?: string;
}

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/**
 * Full-width page hero: navy (with an optional dimmed stock photo) or ivory. Breadcrumbs, eyebrow, H1, intro.
 * The H1 is plain text in the first paint (it is the LCP element); the photo is decorative.
 */
export function PageHero({
  crumbs, title, intro, eyebrow, image, tone, wide, children,
}: {
  crumbs: Crumb[];
  title: string;
  intro?: React.ReactNode;
  eyebrow?: string;
  image?: HeroImage;
  tone?: 'navy' | 'ivory';
  wide?: boolean;
  children?: React.ReactNode;
}) {
  const dark = (tone ?? (image ? 'navy' : 'ivory')) === 'navy';
  return (
    <section
      className={`relative isolate overflow-hidden ${dark ? 'bg-navy text-white' : 'border-b border-sand-line bg-ivory text-ink'}`}
      data-tone={dark ? 'navy' : 'ivory'}
    >
      {dark ? (
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          {image ? (
            <div className="parallax absolute inset-0">
              <Image
                src={image.src}
                alt=""
                fill
                priority
                quality={60}
                sizes="100vw"
                className="object-cover opacity-50"
                style={image.position ? { objectPosition: image.position } : undefined}
              />
            </div>
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/35" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-navy to-transparent" />
          <div className="enter-fade absolute -right-32 -top-24 size-[28rem] rounded-full bg-crimson-600/20 blur-3xl" />
        </div>
      ) : (
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 -z-10 size-[30rem] rounded-full bg-sand blur-3xl" />
      )}
      <div
        className={`mx-auto w-full ${wide ? 'max-w-7xl' : 'max-w-6xl'} px-4 sm:px-6 ${image ? 'pt-10 pb-16 sm:pt-14 sm:pb-24 lg:pb-28' : 'pt-8 pb-12 sm:pt-12 sm:pb-16'} ${dark ? '[&_nav[aria-label=Breadcrumb]]:text-white/65 [&_nav[aria-label=Breadcrumb]_[aria-current]]:text-white [&_nav[aria-label=Breadcrumb]_a:hover]:text-white' : ''}`}
      >
        <Breadcrumbs crumbs={crumbs} />
        <div className="mt-8 max-w-3xl">
          {eyebrow ? (
            <p className={`enter eyebrow ${dark ? 'text-brass' : 'text-crimson-600'}`}>{eyebrow}</p>
          ) : null}
          <h1 className="mt-3 font-display text-[clamp(2.125rem,1.4rem+3vw,3.75rem)] leading-[1.05] font-extrabold tracking-display text-balance">
            {title}
          </h1>
          {intro ? (
            <div className={`enter mt-5 max-w-2xl text-body-lg ${dark ? 'text-white/75' : 'text-slate'} [&_a]:underline [&_a]:underline-offset-4`} style={{ '--d': 2 } as Vars}>
              {intro}
            </div>
          ) : null}
          {children ? <div className="enter mt-8" style={{ '--d': 3 } as Vars}>{children}</div> : null}
        </div>
      </div>
    </section>
  );
}

/** Standard content page frame: hero band (breadcrumbs, H1, intro), body, JSON-LD. Server component. */
export function ContentPage({
  crumbs, title, intro, eyebrow, jsonLd = [], aside, children, wide, image, tone, heroExtra,
}: {
  crumbs: Crumb[];
  title: string;
  intro?: React.ReactNode;
  eyebrow?: string;
  jsonLd?: JsonLdObject[];
  aside?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
  /** Decorative stock photo behind a navy hero. Never imply it is Pranjal's office or a named building. */
  image?: HeroImage;
  tone?: 'navy' | 'ivory';
  /** Extra content under the intro inside the hero (buttons, quick facts). */
  heroExtra?: React.ReactNode;
}) {
  return (
    <>
      <JsonLd data={[breadcrumbJsonLd(crumbs), ...jsonLd]} />
      <PageHero crumbs={crumbs} title={title} intro={intro} eyebrow={eyebrow} image={image} tone={tone} wide={wide}>
        {heroExtra}
      </PageHero>
      <div className={`mx-auto w-full ${wide ? 'max-w-7xl' : 'max-w-6xl'} px-4 pt-12 pb-20 sm:px-6 md:pt-16`}>
        {aside ? (
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14">
            <div className="min-w-0">{children}</div>
            <aside className="lg:sticky lg:top-28 lg:self-start">{aside}</aside>
          </div>
        ) : (
          children
        )}
      </div>
    </>
  );
}

export function Section({ id, title, children, note, eyebrow }: { id?: string; title: string; children: React.ReactNode; note?: React.ReactNode; eyebrow?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-h` : undefined}
      className="reveal scroll-mt-28 border-t border-sand-line py-10 first:border-t-0 first:pt-0"
    >
      {eyebrow ? <p className="eyebrow mb-3 text-crimson-600">{eyebrow}</p> : null}
      <h2 id={id ? `${id}-h` : undefined} className="font-display text-h2 font-bold tracking-display text-ink sm:text-[1.875rem]">{title}</h2>
      {note ? <p className="mt-2 text-ui-sm text-slate">{note}</p> : null}
      <div className="mt-5 space-y-4 text-body leading-relaxed text-ink">{children}</div>
    </section>
  );
}

/** Rounded surface used across content pages. */
export function Card({ children, className = '', tone = 'white' }: { children: React.ReactNode; className?: string; tone?: 'white' | 'sand' | 'ivory' | 'navy' }) {
  const toneClass = {
    white: 'bg-white ring-1 ring-sand-line',
    sand: 'bg-sand',
    ivory: 'bg-ivory ring-1 ring-sand-line',
    navy: 'bg-navy text-white',
  }[tone];
  return <div className={`rounded-3xl p-6 sm:p-7 ${toneClass} ${className}`}>{children}</div>;
}

/** Big number or fact tile. */
export function StatCard({ label, value, hint, tone = 'sand' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: 'sand' | 'navy' | 'white' }) {
  const dark = tone === 'navy';
  return (
    <div className={`reveal-scale flex w-full flex-col rounded-3xl p-6 ${dark ? 'bg-navy text-white' : tone === 'white' ? 'bg-white ring-1 ring-sand-line' : 'bg-sand'}`}>
      <p className={`eyebrow ${dark ? 'text-brass' : 'text-slate'}`}>{label}</p>
      <p className="mt-3 font-display text-h1 font-bold tracking-display tabular-nums">{value}</p>
      {hint ? <p className={`mt-auto pt-3 text-ui-sm ${dark ? 'text-white/60' : 'text-slate'}`}>{hint}</p> : null}
    </div>
  );
}

export function DraftNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="note" className="rounded-2xl border border-warning/40 bg-warning/10 px-5 py-4 text-ui-sm text-ink">
      {children}
    </p>
  );
}
