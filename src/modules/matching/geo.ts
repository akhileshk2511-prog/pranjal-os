// Micro-market geography for matching: adjacency between Andheri West sub-markets and neighbours,
// plus haversine distance on plain lat/lng (works with or without PostGIS).

/** Undirected adjacency by micro-market slug. Edit here when the seed list changes. */
const EDGES: [string, string][] = [
  ['lokhandwala', 'oshiwara'],
  ['lokhandwala', 'four-bungalows'],
  ['lokhandwala', 'seven-bungalows'],
  ['lokhandwala', 'versova'],
  ['lokhandwala', 'veera-desai-road'],
  ['oshiwara', 'veera-desai-road'],
  ['oshiwara', 'jvlr'],
  ['oshiwara', 'jogeshwari-west'],
  ['versova', 'yari-road'],
  ['versova', 'seven-bungalows'],
  ['four-bungalows', 'seven-bungalows'],
  ['four-bungalows', 'dn-nagar'],
  ['four-bungalows', 'juhu'],
  ['veera-desai-road', 'azad-nagar'],
  ['veera-desai-road', 'jogeshwari-west'],
  ['azad-nagar', 'dn-nagar'],
  ['dn-nagar', 'juhu'],
  ['jvlr', 'jogeshwari-west'],
  ['jogeshwari-west', 'goregaon-west'],
  ['juhu', 'santacruz-west'],
];

const ADJ = new Map<string, Set<string>>();
for (const [a, b] of EDGES) {
  if (!ADJ.has(a)) ADJ.set(a, new Set());
  if (!ADJ.has(b)) ADJ.set(b, new Set());
  ADJ.get(a)!.add(b);
  ADJ.get(b)!.add(a);
}

export function areAdjacent(slugA: string, slugB: string): boolean {
  return ADJ.get(slugA)?.has(slugB) ?? false;
}

export function neighboursOf(slug: string): string[] {
  return [...(ADJ.get(slug) ?? [])];
}

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_KM = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Human distance: "800 m", "2 km", "3.5 km". */
export function formatKm(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round((km * 1000) / 100) * 100)} m`;
  const r = Math.round(km * 2) / 2;
  return `${Number.isInteger(r) ? r.toFixed(0) : r.toFixed(1)} km`;
}
