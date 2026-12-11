import type * as React from 'react';
import { Breadcrumbs } from '@/components/site/breadcrumbs';
import { JsonLd } from '@/components/site/json-ld';
import { breadcrumbJsonLd, type Crumb, type JsonLdObject } from '@/modules/site/seo';

/** Standard content page frame: breadcrumbs, H1, intro, JSON-LD. Server component. */
export function ContentPage({
  crumbs, title, intro, eyebrow, jsonLd = [], aside, children, wide,
}: {
  crumbs: Crumb[];
  title: string;
  intro?: React.ReactNode;
  eyebrow?: string;
  jsonLd?: JsonLdObject[];
  aside?: React.ReactNode;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`mx-auto w-full ${wide ? 'max-w-7xl' : 'max-w-5xl'} px-4 py-8 md:px-6 md:py-12`}>
      <JsonLd data={[breadcrumbJsonLd(crumbs), ...jsonLd]} />
      <Breadcrumbs crumbs={crumbs} />
      <header className="mt-4 max-w-3xl">
        {eyebrow ? <p className="text-ui-sm font-semibold uppercase tracking-wide text-brand-600">{eyebrow}</p> : null}
        <h1 className="mt-1 font-display text-h1 font-extrabold text-ink">{title}</h1>
        {intro ? <div className="mt-3 text-body-lg text-slate">{intro}</div> : null}
      </header>
      {aside ? (
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0">{children}</div>
          <aside className="lg:sticky lg:top-24 lg:self-start">{aside}</aside>
        </div>
      ) : (
        <div className="mt-8">{children}</div>
      )}
    </div>
  );
}

export function Section({ id, title, children, note }: { id?: string; title: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-h` : undefined} className="scroll-mt-24 border-t border-line py-8 first:border-t-0 first:pt-0">
      <h2 id={id ? `${id}-h` : undefined} className="font-display text-h3 font-bold text-ink">{title}</h2>
      {note ? <p className="mt-1 text-ui-sm text-slate">{note}</p> : null}
      <div className="mt-4 space-y-3 text-body text-ink">{children}</div>
    </section>
  );
}

export function DraftNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="note" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-ui-sm text-ink">
      {children}
    </p>
  );
}
