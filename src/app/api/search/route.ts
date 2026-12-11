// Hero search submit (plain GET form, works without JS): resolves the inputs to the canonical landing path.
import { NextResponse, type NextRequest } from 'next/server';
import { publicLocalities } from '@/modules/site/search-queries';
import { BUDGETS, pathFor, emptyState, type Purpose } from '@/modules/site/taxonomy';

const PURPOSES: Purpose[] = ['buy', 'rent', 'commercial', 'new-projects'];

export async function GET(req: NextRequest): Promise<Response> {
  const sp = req.nextUrl.searchParams;
  const purpose = (PURPOSES as string[]).includes(sp.get('purpose') ?? '') ? (sp.get('purpose') as Purpose) : 'rent';
  const state = emptyState(purpose);
  const q = (sp.get('q') ?? '').trim().toLowerCase();
  if (q) {
    const locs = await publicLocalities();
    const hit = locs.find((l) => l.name.toLowerCase() === q || l.slug === q) ?? locs.find((l) => l.name.toLowerCase().includes(q));
    if (hit) state.locality = hit.slug;
  }
  const query = new URLSearchParams();
  const bhk = Number(sp.get('bhk'));
  if (bhk >= 1 && bhk <= 9) {
    if (state.locality && (purpose === 'rent' || purpose === 'buy')) {
      state.type = 'flats';
      state.bhk = bhk;
    } else query.set('bhk', String(bhk));
  }
  const [bp, slug] = (sp.get('budget') ?? '').split(':');
  if ((bp === 'rent' || bp === 'buy') && bp === purpose && slug) {
    const band = BUDGETS[bp].find((b) => b.slug === slug);
    if (band) {
      if (state.locality && !state.type) state.budget = band.slug;
      else query.set('max', String(Math.round(band.maxPaise / 100)));
    }
  }
  const qs = query.toString();
  return NextResponse.redirect(new URL(`${pathFor(state)}${qs ? `?${qs}` : ''}`, req.url), 303);
}
