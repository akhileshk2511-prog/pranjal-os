// Location block (tiny island for lazy tiles): an OpenStreetMap tile mosaic with an approximate pin, plus straight-line distances.
import { formatKm, nearbyLandmarks } from './landmarks';
import { MapTiles } from './map-tiles';

const Z = 15;
const T = 256;

function tileXY(lat: number, lng: number): { x: number; y: number } {
  const n = 2 ** Z;
  const r = (lat * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n };
}

export function MapNearby({ lat, lng, place }: { lat: number; lng: number; place: string }) {
  const { x, y } = tileXY(lat, lng);
  const x0 = Math.floor(x) - 2;
  const y0 = Math.floor(y) - 1;
  const px = (x - x0) * T;
  const py = (y - y0) * T;
  const tiles: { key: string; src: string; left: number; top: number }[] = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      tiles.push({ key: `${i}-${j}`, src: `https://tile.openstreetmap.org/${Z}/${x0 + i}/${y0 + j}.png`, left: i * T, top: j * T });
    }
  }
  const near = nearbyLandmarks(lat, lng);
  const osm = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
  return (
    <section aria-labelledby="loc-h" className="reveal scroll-mt-24 space-y-5" id="location">
      <div>
        <p className="eyebrow mb-2 text-crimson-600">The neighbourhood</p>
        <h2 id="loc-h" className="font-display text-h2 font-bold tracking-[-0.02em] text-ink">Location</h2>
      </div>
      <div className="relative h-80 overflow-hidden rounded-3xl bg-sand ring-1 ring-sand-line">
        <MapTiles tiles={tiles} size={T} style={{ left: `calc(50% - ${px}px)`, top: `calc(50% - ${py}px)`, width: 5 * T, height: 3 * T }} />
        <span aria-hidden className="absolute left-1/2 top-1/2 size-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-crimson-600 bg-crimson-600/15 shadow-[0_0_0_12px_rgb(161_1_41/0.08)]" />
        <span className="sr-only">Map showing the approximate area of {place}</span>
        <span className="absolute bottom-1 right-1 rounded-sm bg-white/90 px-1.5 text-caption text-slate">
          © <a href="https://www.openstreetmap.org/copyright" className="underline" rel="noopener noreferrer" target="_blank">OpenStreetMap</a> contributors
        </span>
      </div>
      <p className="text-ui-sm text-slate">
        The circle shows the approximate area, not the exact building.{' '}
        <a href={osm} className="font-semibold text-primary underline-offset-2 hover:underline" rel="noopener noreferrer" target="_blank">
          View larger map
        </a>
      </p>
      {near.length > 0 && (
        <div>
          <h3 className="font-display text-h4 font-semibold text-ink">Nearby</h3>
          <ul className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {near.map((m) => (
              <li key={m.name} className="flex justify-between gap-3 border-b border-sand-line py-2 text-ui-sm">
                <span className="text-ink">{m.name}</span>
                <span className="tabular-nums text-slate">about {formatKm(m.km)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-caption text-slate">Approximate straight-line distances. Travel distance and time will be longer.</p>
        </div>
      )}
    </section>
  );
}
