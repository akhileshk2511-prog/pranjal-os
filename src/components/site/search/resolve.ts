import 'server-only';
import { notFound, permanentRedirect } from 'next/navigation';
import { publicLocalities } from '@/modules/site/search-queries';
import { applySearchParams, headingFor, parseSegments, type Locality, type Purpose, type RawSearchParams, type SearchState } from '@/modules/site/taxonomy';

export async function localityMap(): Promise<Map<string, Locality>> {
  const locs = await publicLocalities();
  return new Map(locs.map((l) => [l.slug, l]));
}

/** Path state for a purpose + segments: 404 on unknown, 308 to canonical order. */
export async function resolvePath(purpose: Purpose, segments: string[] | undefined): Promise<{ state: SearchState; locs: Map<string, Locality>; heading: string }> {
  const locs = await localityMap();
  const r = parseSegments(purpose, segments ?? [], locs);
  if (!r.ok) notFound();
  if (r.redirect) permanentRedirect(r.canonicalPath);
  return { state: r.state, locs, heading: headingFor(r.state, locs) };
}

export function withQuery(state: SearchState, sp: RawSearchParams): SearchState {
  return applySearchParams(state, sp);
}

/** Curated paths prerendered at build: purpose root, each locality, and 1 to 3 BHK flats per locality. */
export async function curatedSegments(purpose: Purpose): Promise<{ segments: string[] }[]> {
  const locs = await publicLocalities();
  const out: { segments: string[] }[] = [{ segments: [] }];
  for (const l of locs) {
    out.push({ segments: [l.slug] });
    if (purpose === 'rent' || purpose === 'buy') for (const b of [1, 2, 3]) out.push({ segments: [l.slug, `${b}-bhk-flats`] });
  }
  if (purpose === 'commercial') out.push({ segments: ['lease'] }, { segments: ['sale'] });
  return out;
}
