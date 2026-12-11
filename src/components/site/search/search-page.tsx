import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { breadcrumbJsonLd, itemListJsonLd, type Crumb } from '@/modules/site/seo';
import { countFor, searchListings, searchPins } from '@/modules/site/search-queries';
import {
  BUDGETS, budgetPurpose, FEATURES, hasQueryFilters, PAGE_SIZE, pathFor, queryFor, robotsFor, SORTS, TYPES,
  type Locality, type Purpose, type RawSearchParams, type SearchState,
} from '@/modules/site/taxonomy';
import type { SearchResult } from '@/modules/site/types';
import { siteUrl } from '@/modules/site/urls';
import { Breadcrumbs } from '../breadcrumbs';
import { JsonLd } from '../json-ld';
import { ListingGrid } from '../listing-card';
import { MapIsland } from '../map-island';
import { resolvePath, withQuery } from './resolve';

type Params = Promise<{ segments?: string[] }>;
type SP = Promise<RawSearchParams>;

const PURPOSE_LABEL: Record<Purpose, string> = { buy: 'Buy', rent: 'Rent', commercial: 'Commercial', 'new-projects': 'New projects' };

function crumbsFor(state: SearchState, locs: Map<string, Locality>, heading: string): Crumb[] {
  const c: Crumb[] = [{ name: 'Home', path: '/' }, { name: PURPOSE_LABEL[state.purpose], path: `/${state.purpose}` }];
  if (state.purpose === 'commercial' && state.commercialMode) c.push({ name: state.commercialMode === 'lease' ? 'Lease' : 'Sale', path: pathFor({ ...state, locality: null, type: null, bhk: null, feature: null, budget: null }) });
  if (state.locality) {
    const l = locs.get(state.locality);
    c.push({ name: l?.name ?? state.locality, path: pathFor({ ...state, type: null, bhk: null, feature: null, budget: null }) });
  }
  const self = pathFor(state);
  if (c[c.length - 1]!.path !== self) c.push({ name: heading, path: self });
  return c;
}

/**
 * Metadata reads path params only, so it is prerendered into <head> with the static shell (query-string
 * reads would push it into the streamed body). Query filters and page 2+ add a noindex tag from the
 * results boundary instead (React hoists it into <head>); the canonical always points at the clean path.
 */
export async function searchMetadata(purpose: Purpose, params: Params): Promise<Metadata> {
  const { segments } = await params;
  const { state, heading } = await resolvePath(purpose, segments);
  const total = await countFor(state);
  const robots = robotsFor(state, total);
  const canonical = siteUrl(pathFor(state));
  return {
    title: heading,
    description: `${formatCount(total)} ${total === 1 ? 'listing' : 'listings'}: ${heading}. Photos, carpet area, prices and deposits, with Pranjal Properties, Andheri West.`,
    alternates: { canonical },
    robots: { index: robots.index, follow: robots.follow },
    openGraph: { title: heading, url: canonical, type: 'website' },
  };
}

/** Search and landing page. The heading streams from params only; results also read the query string. */
export function SearchPage({ purpose, params, searchParams }: { purpose: Purpose; params: Params; searchParams: SP }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Outside Suspense on purpose: params are known at build for curated paths, so the H1 (the LCP
          element) lands in the static shell and paints in the first frame. */}
      <SearchHeader purpose={purpose} params={params} />
      <Suspense fallback={<ResultsSkeleton />}>
        <SearchResults purpose={purpose} params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SearchHeader({ purpose, params }: { purpose: Purpose; params: Params }) {
  const { segments } = await params;
  const { state, locs, heading } = await resolvePath(purpose, segments);
  const total = await countFor(state);
  return (
    <header className="flex flex-col gap-2 pb-4">
      <Breadcrumbs crumbs={crumbsFor(state, locs, heading)} />
      <h1 className="font-display text-h1 font-extrabold text-ink" data-testid="search-h1">{heading}</h1>
      <p className="text-ui text-slate tabular-nums" data-testid="search-count">
        {total === 0 ? 'No homes match right now.' : `${formatCount(total)} ${total === 1 ? 'property' : 'properties'} available`}
      </p>
    </header>
  );
}

function chip(active: boolean): string {
  return cn(
    'inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-ui-sm font-medium tabular-nums focus-visible:shadow-focus focus-visible:outline-none',
    active ? 'border-primary bg-brand-50 text-primary' : 'border-line bg-white text-ink hover:border-primary hover:text-primary',
  );
}

async function SearchResults({ purpose, params, searchParams }: { purpose: Purpose; params: Params; searchParams: SP }) {
  const { segments } = await params;
  const { state: base, locs, heading } = await resolvePath(purpose, segments);
  const state = withQuery(base, await searchParams);
  const result = await searchListings(state);
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const path = pathFor(state);
  const pins = state.view === 'map' ? await searchPins(state) : [];

  const noindex = hasQueryFilters(state) || state.page > 1;

  return (
    <>
      {noindex ? <meta name="robots" content="noindex, follow" /> : null}
      <h2 className="sr-only">Results</h2>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbsFor(base, locs, heading)),
          itemListJsonLd(result.items.map((i) => ({ href: i.href, name: i.title })), heading),
        ]}
      />
      <FilterBar state={state} result={result} locs={locs} />
      <div className="flex flex-wrap items-center justify-between gap-2 py-3">
        <nav aria-label="Sort" className="flex flex-wrap items-center gap-1 text-ui-sm">
          <span className="mr-1 text-slate">Sort:</span>
          {SORTS.map((s) => (
            <Link key={s.key} href={`${path}${queryFor(state, { sort: s.key, page: 1 })}`} prefetch={false} rel="nofollow" className={chip(state.sort === s.key)} aria-current={state.sort === s.key ? 'true' : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-1" role="group" aria-label="View">
          <Link href={`${path}${queryFor(state, { view: 'list' })}`} prefetch={false} className={chip(state.view === 'list')} aria-current={state.view === 'list' ? 'true' : undefined}>List</Link>
          <Link href={`${path}${queryFor(state, { view: 'map' })}`} prefetch={false} rel="nofollow" className={chip(state.view === 'map')} aria-current={state.view === 'map' ? 'true' : undefined} data-testid="map-toggle">Map</Link>
        </div>
      </div>

      {result.total === 0 ? (
        <NoResults state={state} result={result} />
      ) : state.view === 'map' ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="max-h-[75vh] overflow-y-auto pr-1">
            <ListingGrid listings={result.items} />
          </div>
          <div className="sticky top-20 h-[75vh]">
            <MapIsland
              points={pins.filter((p) => p.lat !== null && p.lng !== null).map((p) => ({
                id: p.id, lat: p.lat!, lng: p.lng!, title: p.title, href: p.href,
                pricePaise: p.listingType === 'rent' || p.listingType === 'lease' ? null : p.pricePaise,
                rentPaise: p.listingType === 'rent' || p.listingType === 'lease' ? p.rentPaiseMonthly : null,
                subtitle: p.localityName, imageUrl: p.image?.src ?? null,
              }))}
            />
          </div>
        </div>
      ) : (
        <ListingGrid listings={result.items} preloadFirst={state.page === 1 ? 2 : 0} />
      )}

      {pages > 1 && <Pagination state={state} pages={pages} />}

      {state.page === 1 && result.total > 0 && (
        <aside className="mt-8 flex flex-col items-start gap-3 rounded-xl border border-line bg-brand-50 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-h4 font-bold text-ink">Be the first to hear about new {heading.replace(/^(\d BHK )?/, '$1').toLowerCase()}</h2>
            <p className="text-ui-sm text-slate">Get new matches on WhatsApp or email. No spam, stop any time.</p>
          </div>
          <a href="#" className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-ui font-semibold text-white hover:bg-primary-hover" data-testid="save-search">
            Save this search
          </a>
        </aside>
      )}

      <LinkBlocks state={base} result={result} locs={locs} />
    </>
  );
}

function FilterBar({ state, result, locs }: { state: SearchState; result: SearchResult; locs: Map<string, Locality> }) {
  const bhkHref = (bhk: number | null): string => {
    if (state.locality && (state.purpose === 'rent' || state.purpose === 'buy')) {
      return pathFor({ ...state, type: bhk ? 'flats' : state.type === 'flats' ? null : state.type, bhk, feature: null, budget: null }) + queryFor({ ...state, bhk: null, page: 1 });
    }
    return pathFor(state) + queryFor({ ...state, bhk, type: state.type, page: 1 }).replace(/^$/, '');
  };
  const topLocs = result.localityCounts.slice(0, 10);
  return (
    <div className="flex flex-col gap-2 border-y border-line py-3">
      {result.bhkCounts.length > 0 && (
        <nav aria-label="Filter by BHK" className="flex flex-wrap gap-2">
          <Link href={bhkHref(null)} prefetch={false} className={chip(!state.bhk)}>Any BHK</Link>
          {result.bhkCounts.map((b) => (
            <Link key={b.bhk} href={bhkHref(b.bhk)} prefetch={false} className={chip(state.bhk === b.bhk)}>
              {b.bhk} BHK <span className="text-slate">({b.count})</span>
            </Link>
          ))}
        </nav>
      )}
      {topLocs.length > 1 && (
        <nav aria-label="Filter by locality" className="flex flex-wrap gap-2">
          {topLocs.map((l) => (
            <Link
              key={l.slug}
              href={pathFor({ ...state, locality: l.slug, feature: null, budget: null }) + queryFor({ ...state, page: 1 })}
              prefetch={false}
              className={chip(state.locality === l.slug)}
            >
              {locs.get(l.slug)?.name ?? l.name} <span className="text-slate">({l.count})</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

function Pagination({ state, pages }: { state: SearchState; pages: number }) {
  const path = pathFor(state);
  const href = (p: number) => `${path}${queryFor(state, { page: p })}`;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((p) => p === 1 || p === pages || Math.abs(p - state.page) <= 2);
  return (
    <nav aria-label="Pagination" className="mt-8 flex flex-col items-center gap-3">
      {state.page < pages && (
        <Link href={href(state.page + 1)} prefetch={false} className="inline-flex min-h-11 items-center rounded-md border border-primary px-6 text-ui font-semibold text-primary hover:bg-brand-50" data-testid="load-more">
          Show more homes
        </Link>
      )}
      <ol className="flex flex-wrap items-center gap-1 text-ui-sm">
        {state.page > 1 && (
          <li><Link href={href(state.page - 1)} prefetch={false} rel="prev" className={chip(false)}>Previous</Link></li>
        )}
        {nums.map((p, i) => (
          <li key={p} className="flex items-center gap-1">
            {i > 0 && nums[i - 1] !== p - 1 && <span aria-hidden className="px-1 text-slate">...</span>}
            <Link href={href(p)} prefetch={false} className={chip(p === state.page)} aria-current={p === state.page ? 'page' : undefined}>{p}</Link>
          </li>
        ))}
        {state.page < pages && (
          <li><Link href={href(state.page + 1)} prefetch={false} rel="next" className={chip(false)}>Next</Link></li>
        )}
      </ol>
    </nav>
  );
}

function NoResults({ state, result }: { state: SearchState; result: SearchResult }) {
  const wider = pathFor({ ...state, bhk: null, type: null, feature: null, budget: null });
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-line p-8">
      <h2 className="font-display text-h3 font-bold text-ink">Nothing listed here right now</h2>
      <p className="text-ui text-slate">New homes come in every week. Try a wider search, or tell us what you need and we will call you back.</p>
      <div className="flex flex-wrap gap-2">
        <Link href={wider} className={chip(false)}>See all in this area</Link>
        <Link href={`/${state.purpose}`} className={chip(false)}>See all {PURPOSE_LABEL[state.purpose].toLowerCase()} listings</Link>
        <Link href="/contact" className={chip(false)}>Ask us to find one</Link>
      </div>
      {result.localityCounts.length > 0 && <p className="text-ui-sm text-slate">Nearby areas with listings appear below.</p>}
    </div>
  );
}

function LinkBlocks({ state, result, locs }: { state: SearchState; result: SearchResult; locs: Map<string, Locality> }) {
  const blocks: { title: string; links: { href: string; label: string }[] }[] = [];
  const locName = state.locality ? locs.get(state.locality)?.name ?? '' : 'Andheri West';
  if (state.locality && (state.purpose === 'rent' || state.purpose === 'buy')) {
    blocks.push({
      title: `More in ${locName}`,
      links: [1, 2, 3, 4]
        .filter((b) => b !== state.bhk)
        .map((b) => ({ href: pathFor({ ...state, type: 'flats', bhk: b, feature: null, budget: null }), label: `${b} BHK flats ${state.purpose === 'rent' ? 'for rent' : 'for sale'}` })),
    });
    blocks.push({
      title: 'By feature',
      links: FEATURES.filter((f) => f.purposes.includes(state.purpose) && f.slug !== state.feature).map((f) => ({
        href: pathFor({ ...state, type: state.type ?? 'flats', bhk: null, feature: f.slug, budget: null }),
        label: `${f.label} flats in ${locName}`.replace('with Parking flats', 'flats with parking'),
      })),
    });
    const bp = budgetPurpose(state.purpose);
    if (bp) {
      blocks.push({
        title: 'By budget',
        links: BUDGETS[bp].filter((b) => b.slug !== state.budget).map((b) => ({
          href: pathFor({ ...state, type: null, bhk: null, feature: null, budget: b.slug }),
          label: `${state.purpose === 'rent' ? 'Rent' : 'Price'} ${b.label}`,
        })),
      });
    }
  }
  const nearby = result.localityCounts.filter((l) => l.slug !== state.locality).slice(0, 8);
  if (nearby.length) {
    blocks.push({
      title: 'Nearby localities',
      links: nearby.map((l) => ({ href: pathFor({ ...state, locality: l.slug, feature: null, budget: null }), label: `${locs.get(l.slug)?.name ?? l.name} (${l.count})` })),
    });
  }
  if (state.purpose === 'commercial') {
    blocks.push({
      title: 'Commercial by type',
      links: TYPES.filter((t) => t.commercial).map((t) => ({ href: pathFor({ ...state, type: t.slug, bhk: null }), label: `${t.label} in ${locName}` })),
    });
  }
  if (!blocks.length) return null;
  return (
    <section aria-labelledby="explore-more" className="mt-12 border-t border-line pt-8">
      <h2 id="explore-more" className="mb-4 font-display text-h3 font-bold text-ink">Explore more</h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {blocks.map((b) => (
          <nav key={b.title} aria-label={b.title}>
            <h3 className="mb-2 text-ui font-semibold text-ink">{b.title}</h3>
            <ul className="flex flex-col gap-1">
              {b.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} prefetch={false} className="text-ui-sm text-slate hover:text-primary">{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </section>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-hidden className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-line">
          <div className="aspect-[4/3] bg-neutral-100" />
          <div className="flex flex-col gap-2 p-4">
            <div className="h-6 w-1/3 rounded bg-neutral-100" />
            <div className="h-5 w-3/4 rounded bg-neutral-100" />
            <div className="h-4 w-1/2 rounded bg-neutral-100" />
          </div>
        </div>
      ))}
    </div>
  );
}
