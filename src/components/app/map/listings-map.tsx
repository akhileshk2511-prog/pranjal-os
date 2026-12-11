'use client';
// MapLibre GL map of listings with clustering and Indian-format price pins.
// Tiles default to OpenStreetMap raster tiles (light use only, per the OSM tile usage policy);
// set NEXT_PUBLIC_MAP_TILE_URL and NEXT_PUBLIC_MAP_ATTRIBUTION for a production tile provider.
// Pins and clusters are HTML markers, so no glyph or sprite server is needed.
import * as React from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatBoundsLike, Map as MlMap, MapGeoJSONFeature } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';

type GeoPoint = { type: 'Point'; coordinates: [number, number] };
type PointCollection = { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: GeoPoint; properties: { id: string } }[] };

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  title: string;
  /** Sale price in paise */
  pricePaise?: number | null;
  /** Monthly rent in paise */
  rentPaise?: number | null;
  subtitle?: string | null;
  /** Pin text when the point has no price (e.g. a building name). */
  label?: string | null;
  imageUrl?: string | null;
  href?: string | null;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface ListingsMapProps {
  points: MapPoint[];
  selectedId?: string | null;
  /** Highlight from the list (hovering a row in the list) */
  hoveredId?: string | null;
  onSelect?: (id: string) => void;
  onHover?: (id: string | null) => void;
  /** Called after the user pans or zooms (for "search as I move the map"). */
  onBoundsChange?: (b: Bounds) => void;
  /** Fit all points on first load (default true). */
  fitOnLoad?: boolean;
  className?: string;
  'aria-label'?: string;
}

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const ANDHERI_WEST: [number, number] = [72.8296, 19.1364];

const PIN_BASE =
  'pos-map-pin cursor-pointer select-none whitespace-nowrap rounded-full border border-white px-2 py-0.5 text-[12px] font-semibold tabular-nums shadow-md outline-none transition-transform duration-150 ease-out focus-visible:ring-2 focus-visible:ring-offset-1 motion-reduce:transition-none';
const PIN_IDLE = 'bg-brand-600 text-white';
const PIN_ACTIVE = 'bg-crimson-600 text-white scale-110 z-10';
const CLUSTER =
  'pos-map-cluster flex cursor-pointer items-center justify-center rounded-full border-2 border-white bg-brand-700 font-semibold text-white shadow-md tabular-nums';

function pinLabel(p: { pricePaise?: number | null; rentPaise?: number | null; label?: string | null }): string {
  if (p.label) return p.label;
  if (p.rentPaise != null) return formatINRCompact(p.rentPaise);
  if (p.pricePaise != null) return formatINRCompact(p.pricePaise);
  return 'Price on request';
}

// MapLibre locates its worker relative to its own module URL, which bundling breaks. Serve it from a route.
if (typeof window !== 'undefined' && !maplibregl.getWorkerUrl()) maplibregl.setWorkerUrl('/api/map/worker');

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export default function ListingsMap({
  points,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onBoundsChange,
  fitOnLoad = true,
  className,
  'aria-label': ariaLabel = 'Map of listings',
}: ListingsMapProps) {
  const container = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<MlMap | null>(null);
  const markers = React.useRef(new Map<string, maplibregl.Marker>());
  const popup = React.useRef<maplibregl.Popup | null>(null);
  const byId = React.useRef(new Map<string, MapPoint>());
  const cb = React.useRef({ onSelect, onHover, onBoundsChange });
  const active = React.useRef({ selectedId, hoveredId });
  // Latest props for map event handlers, synced before any effect below runs.
  React.useLayoutEffect(() => {
    cb.current = { onSelect, onHover, onBoundsChange };
    active.current = { selectedId, hoveredId };
    byId.current = new Map(points.map((p) => [p.id, p]));
  });
  const [ready, setReady] = React.useState(false);

  const geojson = React.useMemo<PointCollection>(() => {
    return {
      type: 'FeatureCollection',
      features: points
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
        .map((p) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] as [number, number] },
          properties: { id: p.id },
        })),
    };
  }, [points]);

  const paintPin = React.useCallback((el: HTMLElement, id: string) => {
    const on = active.current.selectedId === id || active.current.hoveredId === id;
    el.className = cn(PIN_BASE, on ? PIN_ACTIVE : PIN_IDLE);
    el.setAttribute('aria-pressed', String(active.current.selectedId === id));
  }, []);

  const showCard = React.useCallback((id: string) => {
    const map = mapRef.current;
    const p = byId.current.get(id);
    if (!map || !p) return;
    popup.current?.remove();
    const img = p.imageUrl ? `<img src="${escapeHtml(p.imageUrl)}" alt="" class="mb-1.5 h-24 w-full rounded-md object-cover" />` : '';
    const sub = p.subtitle ? `<div class="text-[12px] text-neutral-600">${escapeHtml(p.subtitle)}</div>` : '';
    popup.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 18, maxWidth: '240px', className: 'pos-map-card' })
      .setLngLat([p.lng, p.lat])
      .setHTML(
        `<div class="w-52 text-neutral-900">${img}<div class="text-[13px] font-semibold leading-snug">${escapeHtml(p.title)}</div>${sub}${
          p.rentPaise != null || p.pricePaise != null || !p.label
            ? `<div class="mt-0.5 text-[13px] font-semibold tabular-nums text-brand-700">${escapeHtml(
                p.rentPaise != null ? `${formatINRCompact(p.rentPaise)}/month` : pinLabel({ ...p, label: null }),
              )}</div>`
            : ''
        }</div>`,
      )
      .addTo(map);
  }, []);

  const renderMarkers = React.useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource('listings') || !map.isSourceLoaded('listings')) return;
    const feats = map.querySourceFeatures('listings') as MapGeoJSONFeature[];
    const seen = new Set<string>();
    for (const f of feats) {
      const coords = (f.geometry as unknown as GeoPoint).coordinates;
      const props = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; id?: string };
      if (props.cluster) {
        const key = `c${props.cluster_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!markers.current.has(key)) {
          const el = document.createElement('button');
          el.type = 'button';
          const n = props.point_count ?? 0;
          const size = n < 10 ? 32 : n < 50 ? 40 : 48;
          el.className = CLUSTER;
          el.style.width = el.style.height = `${size}px`;
          el.style.fontSize = '13px';
          el.textContent = String(n);
          el.setAttribute('aria-label', `${n} listings here, zoom in`);
          el.addEventListener('click', async () => {
            const src = map.getSource('listings') as GeoJSONSource;
            const zoom = await src.getClusterExpansionZoom(props.cluster_id!);
            if (reducedMotion()) map.jumpTo({ center: coords, zoom });
            else map.easeTo({ center: coords, zoom, duration: 250 });
          });
          markers.current.set(key, new maplibregl.Marker({ element: el }).setLngLat(coords).addTo(map));
        }
      } else if (props.id) {
        const id = props.id;
        const key = `p${id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const existing = markers.current.get(key);
        if (existing) {
          paintPin(existing.getElement(), id);
          continue;
        }
        const p = byId.current.get(id);
        const el = document.createElement('button');
        el.type = 'button';
        el.dataset.listingId = id;
        el.textContent = p ? pinLabel(p) : '';
        el.setAttribute('aria-label', p ? `${p.title}, ${pinLabel(p)}` : 'Listing');
        paintPin(el, id);
        el.addEventListener('mouseenter', () => {
          cb.current.onHover?.(id);
          showCard(id);
        });
        el.addEventListener('mouseleave', () => {
          cb.current.onHover?.(null);
          popup.current?.remove();
        });
        el.addEventListener('focus', () => showCard(id));
        el.addEventListener('blur', () => popup.current?.remove());
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          cb.current.onSelect?.(id);
        });
        markers.current.set(key, new maplibregl.Marker({ element: el }).setLngLat(coords).addTo(map));
      }
    }
    for (const [key, m] of markers.current) {
      if (!seen.has(key)) {
        m.remove();
        markers.current.delete(key);
      }
    }
  }, [paintPin, showCard]);

  // Create the map once.
  React.useEffect(() => {
    if (!container.current) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: {
        version: 8,
        sources: {
          osm: { type: 'raster', tiles: [TILE_URL], tileSize: 256, maxzoom: 19, attribution: ATTRIBUTION },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: ANDHERI_WEST,
      zoom: 13,
      attributionControl: { compact: true },
      cooperativeGestures: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(renderMarkers);
    };
    map.on('load', () => {
      map.addSource('listings', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, cluster: true, clusterRadius: 48, clusterMaxZoom: 15 });
      // Invisible layer so the clustered source loads; visuals are HTML markers.
      map.addLayer({ id: 'listings-hit', type: 'circle', source: 'listings', paint: { 'circle-radius': 1, 'circle-opacity': 0 } });
      setReady(true);
    });
    map.on('render', schedule);
    map.on('moveend', () => {
      const b = map.getBounds();
      cb.current.onBoundsChange?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() });
    });
    const markerMap = markers.current;
    return () => {
      cancelAnimationFrame(raf);
      popup.current?.remove();
      for (const m of markerMap.values()) m.remove();
      markerMap.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [renderMarkers]);

  // Data updates.
  const fitted = React.useRef(false);
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const [key, m] of markers.current) {
      if (key.startsWith('p')) {
        m.remove();
        markers.current.delete(key);
      }
    }
    (map.getSource('listings') as GeoJSONSource).setData(geojson);
    if (fitOnLoad && !fitted.current && geojson.features.length > 0) {
      fitted.current = true;
      const b = new maplibregl.LngLatBounds();
      for (const f of geojson.features) b.extend(f.geometry.coordinates);
      map.fitBounds(b as LngLatBoundsLike, { padding: 48, maxZoom: 15, duration: 0 });
    }
  }, [geojson, ready, fitOnLoad]);

  // Selection and hover from the list: repaint pins, bring the selected pin into view.
  React.useEffect(() => {
    for (const [key, m] of markers.current) if (key.startsWith('p')) paintPin(m.getElement(), key.slice(1));
    const map = mapRef.current;
    const p = selectedId ? byId.current.get(selectedId) : null;
    if (map && p && !map.getBounds().contains([p.lng, p.lat])) {
      if (reducedMotion()) map.jumpTo({ center: [p.lng, p.lat] });
      else map.easeTo({ center: [p.lng, p.lat], duration: 250 });
    }
  }, [selectedId, hoveredId, paintPin]);

  return (
    <div
      ref={container}
      role="region"
      aria-label={ariaLabel}
      className={cn('relative h-full min-h-80 w-full overflow-hidden rounded-lg border border-border bg-neutral-100', className)}
    />
  );
}
