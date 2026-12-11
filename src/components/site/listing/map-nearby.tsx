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
    <section aria-labelledby="loc-h" className="space-y-4" id="location">
      <h2 id="loc-h" className="font-display text-h3 font-semibold text-ink">Location</h2>
      <div className="relative h-72 overflow-hidden rounded-lg border border-line bg-neutral-100">
        <MapTiles tiles={tiles} size={T} style={{ left: `calc(50% - ${px}px)`, top: `calc(50% - ${py}px)`, width: 5 * T, height: 3 * T }} />
        <span aria-hidden className="absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/15" />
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
          <h3 className="text-body font-semibold text-ink">Nearby</h3>
          <ul className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {near.map((m) => (
              <li key={m.name} className="flex justify-between gap-3 border-b border-line py-1.5 text-ui-sm">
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
