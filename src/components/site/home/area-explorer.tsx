import Image from 'next/image';
import Link from 'next/link';
import { formatCount } from '@/lib/format';
import type { CardImage } from '@/modules/site/types';

export interface AreaCount { slug: string; name: string; rent: number; buy: number; commercial: number }

/** Schematic positions on a 400 x 480 board (north up, sea to the west). Not to scale. */
const POS: Record<string, [number, number]> = {
  'kandivali-west': [186, 22],
  'goregaon-west': [262, 46],
  'jogeshwari-west': [318, 96],
  oshiwara: [232, 112],
  jvlr: [356, 138],
  'yari-road': [98, 150],
  lokhandwala: [182, 186],
  'veera-desai-road': [282, 176],
  versova: [112, 214],
  'andheri-west': [272, 246],
  'azad-nagar': [226, 270],
  'seven-bungalows': [140, 268],
  'four-bungalows': [172, 306],
  'dn-nagar': [226, 330],
  juhu: [150, 392],
  'santacruz-west': [214, 446],
};

const FALLBACK = ['/stock/exterior-tower.webp', '/stock/interior-living.webp', '/stock/interior-bedroom.webp', '/stock/interior-kitchen.webp', '/stock/exterior-villa.webp'];

function Arrow({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  );
}

/** Hover links between the tiles and the map dots, written as CSS :has() rules (no JS). */
function linkCss(slugs: string[]): string {
  const rules = slugs.map(
    (s) =>
      `.area-explorer:has([data-area="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"],.area-explorer:has([data-dot="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"]{opacity:1}` +
      `.area-explorer:has([data-area="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"] .dot-core,.area-explorer:has([data-dot="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"] .dot-core{r:9;fill:#C4123F}` +
      `.area-explorer:has([data-area="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"] .dot-label,.area-explorer:has([data-dot="${s}"]:is(:hover,:focus-visible)) [data-dot="${s}"] .dot-label{opacity:1;font-weight:700}` +
      `.area-explorer:has([data-dot="${s}"]:is(:hover,:focus-visible)) [data-area="${s}"]{box-shadow:0 0 0 2px #B08A4E;transform:translateY(-4px)}`,
  );
  return (
    `.area-explorer:has(:is([data-area],[data-dot]):is(:hover,:focus-visible)) [data-dot]{opacity:.35}` +
    `.area-explorer [data-dot] .dot-core{transition:r .3s cubic-bezier(.23,1,.32,1),fill .3s}` +
    rules.join('')
  );
}

function AreaMap({ areas }: { areas: AreaCount[] }) {
  const placed = areas.filter((a) => POS[a.slug]);
  return (
    <figure className="relative overflow-hidden rounded-[2rem] bg-navy-800/60 ring-1 ring-white/10">
      <svg viewBox="0 0 400 480" className="block h-auto w-full" role="img" aria-labelledby="area-map-title">
        <title id="area-map-title">Map of the neighbourhoods we cover, from Kandivali West in the north to Santacruz West in the south</title>
        <defs>
          <linearGradient id="sea" x1="0" x2="1">
            <stop offset="0" stopColor="#0A6DB3" stopOpacity="0.55" />
            <stop offset="1" stopColor="#0A6DB3" stopOpacity="0.08" />
          </linearGradient>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" stroke="#fff" strokeOpacity="0.05" />
          </pattern>
          <radialGradient id="glow">
            <stop offset="0" stopColor="#C4123F" stopOpacity="0.55" />
            <stop offset="1" stopColor="#C4123F" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="480" fill="url(#grid)" />
        {/* Sea and coastline */}
        <path d="M0 0H70C58 40 74 70 62 110S96 170 84 210 118 260 110 300 136 360 124 400 150 450 140 480H0Z" fill="url(#sea)" />
        <path d="M70 0C58 40 74 70 62 110S96 170 84 210 118 260 110 300 136 360 124 400 150 450 140 480" fill="none" stroke="#6FAEDB" strokeOpacity="0.6" strokeWidth="1.5" strokeDasharray="2 5" />
        <text x="26" y="300" fill="#A8CDE9" fillOpacity="0.7" fontSize="11" letterSpacing="4" transform="rotate(-90 26 300)" className="font-sans">ARABIAN SEA</text>
        {/* Roads */}
        <g fill="none" strokeLinecap="round">
          <path d="M214 0C206 120 196 240 204 480" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" />
          <path d="M326 0C318 140 306 300 300 480" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" />
          <path d="M226 124C280 128 340 136 400 144" stroke="#fff" strokeOpacity="0.22" strokeWidth="3" />
          <path d="M118 176C132 260 150 360 170 480" stroke="#fff" strokeOpacity="0.14" strokeWidth="2" strokeDasharray="6 6" />
          <path d="M360 0C356 160 350 320 346 480" stroke="#B08A4E" strokeOpacity="0.5" strokeWidth="2" strokeDasharray="1 6" />
        </g>
        <g fill="#fff" fillOpacity="0.4" fontSize="8.5" letterSpacing="1.5" className="font-sans">
          <text x="200" y="470" transform="rotate(-88 200 470)">LINK ROAD</text>
          <text x="296" y="470" transform="rotate(-88 296 470)">S.V. ROAD</text>
          <text x="350" y="300" transform="rotate(-89 350 300)" fill="#B08A4E" fillOpacity="0.8">WESTERN LINE</text>
        </g>
        {/* Neighbourhood dots */}
        {placed.map((a, i) => {
          const [x, y] = POS[a.slug]!;
          const total = a.rent + a.buy + a.commercial;
          const right = x < 300;
          return (
            <a key={a.slug} href={`/areas/${a.slug}`} data-dot={a.slug} className="transition-opacity duration-300 focus-visible:outline-none" aria-label={`${a.name}, ${formatCount(total)} listings`}>
              <circle cx={x} cy={y} r="22" fill="url(#glow)" className="area-pulse" style={{ animationDelay: `${(i % 6) * 0.4}s` }} />
              <circle className="dot-core" cx={x} cy={y} r="5.5" fill="#fff" stroke="#011B30" strokeWidth="2" />
              <text
                className="dot-label font-display"
                x={right ? x + 11 : x - 11}
                y={y + 4}
                textAnchor={right ? 'start' : 'end'}
                fill="#fff"
                fillOpacity="0.92"
                fontSize="12"
                fontWeight="600"
                style={{ opacity: 0.85, transition: 'opacity .3s' }}
              >
                {a.name}
              </text>
            </a>
          );
        })}
        <g transform="translate(372 438)" fill="none" stroke="#fff" strokeOpacity="0.5">
          <circle r="14" />
          <path d="M0-10 4 2 0 0-4 2Z" fill="#fff" fillOpacity="0.7" stroke="none" />
          <text y="-18" textAnchor="middle" fontSize="9" fill="#fff" fillOpacity="0.6" stroke="none">N</text>
        </g>
      </svg>
      <figcaption className="absolute bottom-3 left-4 text-caption text-white/45">Schematic map, not to scale</figcaption>
    </figure>
  );
}

/**
 * Home page "Every corner" section: an interactive schematic map beside photo tiles of the busiest areas.
 * Hovering a tile lights its dot on the map and the other way round (CSS :has), dots pulse softly.
 */
export function AreaExplorer({ areas, covers }: { areas: AreaCount[]; covers: Record<string, CardImage> }) {
  const tiles = areas.slice(0, 6);
  const totals = areas.reduce((t, a) => t + a.rent + a.buy + a.commercial, 0);
  return (
    <section aria-labelledby="areas" className="area-explorer relative overflow-hidden bg-navy py-20 text-white lg:py-28">
      <style>{linkCss(areas.map((a) => a.slug))}</style>
      <div aria-hidden className="absolute -right-40 top-0 size-[40rem] rounded-full bg-brand-600/20 blur-3xl" />
      <div aria-hidden className="absolute -left-40 bottom-0 size-[30rem] rounded-full bg-crimson-600/15 blur-3xl" />
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <div className="reveal mb-10 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <p className="eyebrow text-brass">Neighbourhoods</p>
            <h2 id="areas" className="mt-3 font-display text-section font-bold tracking-display text-balance">Every corner of Andheri West, and beyond</h2>
          </div>
          <p className="text-body-lg text-white/70 lg:justify-self-end lg:text-right">
            <span className="font-display text-h1 font-bold text-white tabular-nums">{formatCount(totals)}</span> homes and offices across{' '}
            <span className="font-semibold text-white">{areas.length} neighbourhoods</span>, from Kandivali to Santacruz. Pick an area on the map or below.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-10">
          <div className="reveal-scale lg:sticky lg:top-28 lg:self-start">
            <AreaMap areas={areas} />
          </div>

          <ul className="grid grid-cols-2 gap-3 sm:gap-4">
            {tiles.map((a, i) => {
              const big = i === 0;
              const img = covers[a.slug];
              const src = img?.src ?? FALLBACK[i % FALLBACK.length]!;
              const total = a.rent + a.buy + a.commercial;
              return (
                <li key={a.slug} className={`reveal-scale ${big ? 'col-span-2' : ''}`} style={{ '--d': i % 3 } as React.CSSProperties}>
                  <Link
                    href={`/areas/${a.slug}`}
                    data-area={a.slug}
                    className={`group relative flex overflow-hidden rounded-3xl bg-navy-800 ring-1 ring-white/10 transition-[transform,box-shadow] duration-500 ease-[var(--ease-out)] hover:-translate-y-1 hover:ring-brass focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass ${big ? 'aspect-[16/9]' : 'aspect-[4/5] sm:aspect-[5/4]'}`}
                  >
                    <Image
                      src={src}
                      alt=""
                      fill
                      quality={60}
                      sizes={big ? '(min-width: 1024px) 720px, 100vw' : '(min-width: 1024px) 360px, 50vw'}
                      className="object-cover transition-transform duration-1000 ease-[var(--ease-out)] group-hover:scale-110"
                    />
                    <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy via-navy/45 to-navy/5 transition-colors duration-500 group-hover:via-navy/30" />
                    <span className="absolute left-4 top-4 font-display text-ui-sm font-bold text-white/70 tabular-nums sm:left-5 sm:top-5">{String(i + 1).padStart(2, '0')}</span>
                    <span className="absolute right-4 top-4 flex size-10 items-center justify-center rounded-full bg-white/15 backdrop-blur transition-all duration-500 group-hover:rotate-45 group-hover:bg-white group-hover:text-navy sm:right-5 sm:top-5">
                      <Arrow />
                    </span>
                    <span className="relative mt-auto flex w-full flex-col gap-2 p-4 sm:p-5">
                      {big ? <span className="eyebrow text-brass">Most homes right now</span> : null}
                      <span className={`font-display font-bold leading-tight tracking-display ${big ? 'text-section' : 'text-h3 sm:text-h2'}`}>{a.name}</span>
                      <span className="flex flex-wrap gap-1.5 text-caption sm:text-ui-sm">
                        <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-navy tabular-nums">{formatCount(total)} listings</span>
                        {/* Detail chips slide up on hover (always visible on touch screens) */}
                        <span className="flex flex-wrap gap-1.5 transition-all duration-500 ease-[var(--ease-out)] [@media(hover:hover)]:translate-y-2 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-visible:translate-y-0 [@media(hover:hover)]:group-focus-visible:opacity-100">
                          {a.rent ? <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold backdrop-blur tabular-nums">{formatCount(a.rent)} rent</span> : null}
                          {a.buy ? <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold backdrop-blur tabular-nums">{formatCount(a.buy)} buy</span> : null}
                          {a.commercial ? <span className="hidden rounded-full bg-white/15 px-2.5 py-1 font-semibold backdrop-blur tabular-nums sm:inline">{formatCount(a.commercial)} commercial</span> : null}
                        </span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
            <li className="reveal-scale" style={{ '--d': 1 } as React.CSSProperties}>
              <Link
                href="/areas"
                className="group flex h-full min-h-40 flex-col justify-between rounded-3xl border border-dashed border-white/25 p-5 transition-colors duration-300 hover:border-brass hover:bg-white/5"
              >
                <span className="font-display text-h2 font-bold leading-tight">All {areas.length} areas</span>
                <span className="flex flex-wrap gap-1.5">
                  {areas.slice(6, 11).map((a) => (
                    <span key={a.slug} className="rounded-full bg-white/10 px-2.5 py-1 text-caption text-white/80">{a.name}</span>
                  ))}
                </span>
                <span className="inline-flex items-center gap-2 text-ui font-semibold text-brass">
                  Explore areas <Arrow className="size-4 transition-transform duration-300 group-hover:rotate-45" />
                </span>
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
