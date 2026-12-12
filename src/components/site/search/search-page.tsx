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
const PURPOSE_EYEBROW: Record<Purpose, string> = { buy: 'Homes for sale', rent: 'Homes for rent', commercial: 'Offices, shops and showrooms', 'new-projects': 'New launches' };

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
    <>
      {/* Outside Suspense on purpose: params are known at build for curated paths, so the H1 (the LCP
          element) lands in the static shell and paints in the first frame. */}
      <div className="relative overflow-hidden border-b border-sand-line bg-ivory">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-32 size-[28rem] rounded-full bg-[radial-gradient(circle,rgb(176_138_78/0.16),transparent_65%)]" />
        <div className="relative mx-auto max-w-7xl px-4 pt-6 pb-8 sm:px-6 sm:pt-8 sm:pb-10">
          <SearchHeader purpose={purpose} params={params} />
        </div>
      </div>
      <div className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <Suspense fallback={<ResultsSkeleton />}>
          <SearchResults purpose={purpose} params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function SearchHeader({ purpose, params }: { purpose: Purpose; params: Params }) {
  const { segments } = await params;
  const { state, locs, heading } = await resolvePath(purpose, segments);
  const total = await countFor(state);
  return (
    <header className="flex flex-col gap-4">
      <Breadcrumbs crumbs={crumbsFor(state, locs, heading)} />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="max-w-3xl">
          <p className="eyebrow text-crimson-600">{PURPOSE_EYEBROW[state.purpose]}</p>
          <h1 className="mt-3 font-display text-section font-extrabold tracking-display text-balance text-ink" data-testid="search-h1">{heading}</h1>
        </div>
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-ui font-semibold text-ink tabular-nums shadow-xs ring-1 ring-sand-line" data-testid="search-count">
          {total > 0 ? (
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#25D366] opacity-60 motion-reduce:hidden" />
              <span className="relative inline-flex size-2 rounded-full bg-[#25D366]" />
            </span>
          ) : null}
          {total === 0 ? 'No homes match right now.' : `${formatCount(total)} ${total === 1 ? 'property' : 'properties'} available`}
        </p>
      </div>
    </header>
  );
}

/** "2 BHK Flats for Rent in Andheri West" -> "2 BHK flats for rent in Andheri West" (place names keep their capitals). */
function alertNoun(heading: string): string {
  const at = heading.indexOf(' in ');
  const head = at === -1 ? heading : heading.slice(0, at);
  const tail = at === -1 ? '' : heading.slice(at);
  return head.replace(/\b(?!BHK\b)[A-Z][a-z]+/g, (w) => w.toLowerCase()) + tail;
}

function chip(active: boolean): string {
  return cn(
    'inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-ui-sm font-semibold tabular-nums transition-colors duration-200 focus-visible:shadow-focus focus-visible:outline-none',
    active ? 'border-navy bg-navy text-white' : 'border-sand-line bg-white text-ink hover:border-navy',
  );
}

function count(active: boolean): string {
  return cn('rounded-full px-1.5 py-0.5 text-caption', active ? 'bg-white/15 text-white' : 'bg-sand text-slate');
}

function segment(active: boolean): string {
  return cn(
    'inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-ui-sm font-semibold transition-all duration-200 focus-visible:shadow-focus focus-visible:outline-none',
    active ? 'bg-white text-ink shadow-sm' : 'text-slate hover:text-ink',
  );
}

const ROW = 'no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0';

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
      <div className="flex flex-col gap-3 pt-4 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Sort" className={cn(ROW, 'items-center text-ui-sm')}>
          <span className="eyebrow mr-1 shrink-0 text-[0.6875rem] text-slate">Sort</span>
          {SORTS.map((s) => (
            <Link key={s.key} href={`${path}${queryFor(state, { sort: s.key, page: 1 })}`} prefetch={false} rel="nofollow" className={cn(chip(state.sort === s.key), 'min-h-9 px-3.5')} aria-current={state.sort === s.key ? 'true' : undefined}>
              {s.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 self-start rounded-full bg-sand p-1 sm:self-auto" role="group" aria-label="View">
          <Link href={`${path}${queryFor(state, { view: 'list' })}`} prefetch={false} className={segment(state.view === 'list')} aria-current={state.view === 'list' ? 'true' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>
            List
          </Link>
          <Link href={`${path}${queryFor(state, { view: 'map' })}`} prefetch={false} rel="nofollow" className={segment(state.view === 'map')} aria-current={state.view === 'map' ? 'true' : undefined} data-testid="map-toggle">
            <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 4-5 2v14l5-2 6 2 5-2V4l-5 2-6-2ZM9 4v14M15 6v14" /></svg>
            Map
          </Link>
        </div>
      </div>

      {result.total === 0 ? (
        <NoResults state={state} result={result} />
      ) : state.view === 'map' ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="max-h-[75vh] overflow-y-auto rounded-3xl pr-1">
            <ListingGrid listings={result.items} />
          </div>
          <div className="sticky top-36 h-[75vh] overflow-hidden rounded-3xl ring-1 ring-sand-line">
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
        <aside className="reveal relative mt-14 overflow-hidden rounded-3xl bg-navy p-7 text-white sm:p-10">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-crimson-600/30 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 size-72 rounded-full bg-brand-600/40 blur-3xl" />
          <div className="relative flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <p className="eyebrow text-brass">New listings alert</p>
              <h2 className="mt-3 font-display text-h1 font-bold tracking-display text-balance">Be the first to hear about new {alertNoun(heading)}</h2>
              <p className="mt-2 text-ui text-white/70">Get new matches on WhatsApp or email. No spam, stop any time.</p>
            </div>
            <a href="#" className="press group inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-white px-6 text-ui font-bold text-navy transition-colors hover:bg-ivory" data-testid="save-search">
              <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
              Save this search
            </a>
          </div>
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
    <>
      {result.bhkCounts.length > 0 && (
        <div className="sticky top-[65px] z-20 -mx-4 border-b border-sand-line bg-white/90 px-4 py-3 backdrop-blur-md sm:top-[73px] sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <nav aria-label="Filter by BHK" className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <span className="eyebrow mr-1 hidden shrink-0 text-[0.6875rem] text-slate sm:inline">Size</span>
            <Link href={bhkHref(null)} prefetch={false} className={chip(!state.bhk)}>Any BHK</Link>
            {result.bhkCounts.map((b) => (
              <Link key={b.bhk} href={bhkHref(b.bhk)} prefetch={false} className={chip(state.bhk === b.bhk)}>
                {b.bhk} BHK <span className={count(state.bhk === b.bhk)}>{b.count}</span>
              </Link>
            ))}
          </nav>
        </div>
      )}
      {topLocs.length > 1 && (
        <nav aria-label="Filter by locality" className={cn(ROW, 'items-center pt-4')}>
          <span className="eyebrow mr-1 shrink-0 text-[0.6875rem] text-slate">Area</span>
          {topLocs.map((l) => (
            <Link
              key={l.slug}
              href={pathFor({ ...state, locality: l.slug, feature: null, budget: null }) + queryFor({ ...state, page: 1 })}
              prefetch={false}
              className={chip(state.locality === l.slug)}
            >
              {locs.get(l.slug)?.name ?? l.name} <span className={count(state.locality === l.slug)}>{l.count}</span>
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}

function Pagination({ state, pages }: { state: SearchState; pages: number }) {
  const path = pathFor(state);
  const href = (p: number) => `${path}${queryFor(state, { page: p })}`;
  const nums = Array.from({ length: pages }, (_, i) => i + 1).filter((p) => p === 1 || p === pages || Math.abs(p - state.page) <= 2);
  return (
    <nav aria-label="Pagination" className="mt-12 flex flex-col items-center gap-5">
      <p className="text-ui-sm text-slate tabular-nums">Page {state.page} of {pages}</p>
      {state.page < pages && (
        <Link href={href(state.page + 1)} prefetch={false} className="press group inline-flex min-h-12 items-center gap-2 rounded-full bg-navy px-7 text-ui font-bold text-white transition-colors hover:bg-navy-800" data-testid="load-more">
          Show more homes
          <svg viewBox="0 0 24 24" aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-y-0.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        </Link>
      )}
      <ol className="flex flex-wrap items-center justify-center gap-1.5 text-ui-sm">
        {state.page > 1 && (
          <li><Link href={href(state.page - 1)} prefetch={false} rel="prev" className={chip(false)}>Previous</Link></li>
        )}
        {nums.map((p, i) => (
          <li key={p} className="flex items-center gap-1.5">
            {i > 0 && nums[i - 1] !== p - 1 && <span aria-hidden className="px-1 text-slate">...</span>}
            <Link href={href(p)} prefetch={false} className={cn(chip(p === state.page), 'min-w-10 justify-center px-0')} aria-current={p === state.page ? 'page' : undefined}>{p}</Link>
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
    <div className="flex flex-col items-start gap-4 rounded-3xl bg-ivory p-8 ring-1 ring-sand-line sm:p-10">
      <p className="eyebrow text-crimson-600">No matches yet</p>
      <h2 className="font-display text-h1 font-bold tracking-display text-ink">Nothing listed here right now</h2>
      <p className="max-w-xl text-body text-slate">New homes come in every week. Try a wider search, or tell us what you need and we will call you back.</p>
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
    <section aria-labelledby="explore-more" className="mt-16 border-t border-sand-line pt-12">
      <p className="eyebrow text-crimson-600">Keep looking</p>
      <h2 id="explore-more" className="mt-3 mb-8 font-display text-section font-bold tracking-display text-ink">Explore more</h2>
      <div className="grid gap-8 lg:grid-cols-2">
        {blocks.map((b) => (
          <nav key={b.title} aria-label={b.title} className="reveal">
            <h3 className="eyebrow mb-3 text-[0.6875rem] text-slate">{b.title}</h3>
            <ul className="flex flex-wrap gap-2">
              {b.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} prefetch={false} className="inline-flex min-h-10 items-center rounded-full bg-sand px-4 text-ui-sm font-medium text-ink transition-colors duration-200 hover:bg-navy hover:text-white">{l.label}</Link>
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
    <div aria-hidden className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl ring-1 ring-sand-line">
          <div className="skeleton-shimmer aspect-[4/3]" />
          <div className="flex flex-col gap-2 p-5">
            <div className="h-6 w-1/3 rounded-full bg-sand" />
            <div className="h-5 w-3/4 rounded-full bg-sand" />
            <div className="h-4 w-1/2 rounded-full bg-sand" />
          </div>
        </div>
      ))}
    </div>
  );
}
