// Well-known West Mumbai reference points. Coordinates are approximate (to about 200 m) and distances
// computed from them are straight-line estimates, labelled as such on the page.
export interface Landmark {
  name: string;
  kind: 'metro' | 'rail' | 'mall' | 'hospital' | 'beach' | 'airport' | 'business';
  lat: number;
  lng: number;
}

export const LANDMARKS: Landmark[] = [
  { name: 'Andheri railway station', kind: 'rail', lat: 19.1197, lng: 72.8464 },
  { name: 'Bandra railway station', kind: 'rail', lat: 19.0544, lng: 72.8406 },
  { name: 'Versova Metro', kind: 'metro', lat: 19.131, lng: 72.8213 },
  { name: 'D N Nagar Metro', kind: 'metro', lat: 19.124, lng: 72.8318 },
  { name: 'Azad Nagar Metro', kind: 'metro', lat: 19.1287, lng: 72.8398 },
  { name: 'Infiniti Mall, Andheri', kind: 'mall', lat: 19.1406, lng: 72.8337 },
  { name: 'Kokilaben Hospital', kind: 'hospital', lat: 19.1314, lng: 72.8255 },
  { name: 'Juhu Beach', kind: 'beach', lat: 19.0988, lng: 72.8265 },
  { name: 'Mumbai Airport T2', kind: 'airport', lat: 19.099, lng: 72.874 },
  { name: 'Bandra Kurla Complex', kind: 'business', lat: 19.066, lng: 72.868 },
  { name: 'Powai Lake', kind: 'business', lat: 19.1273, lng: 72.9058 },
];

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat);
  const dLng = r(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

export function nearbyLandmarks(lat: number, lng: number, limit = 6): { name: string; kind: Landmark['kind']; km: number }[] {
  return LANDMARKS.map((m) => ({ name: m.name, kind: m.kind, km: haversineKm(lat, lng, m.lat, m.lng) }))
    .filter((m) => m.km <= 15)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit);
}

export function formatKm(km: number): string {
  return km < 1 ? `${Math.max(100, Math.round(km * 10) * 100)} m` : `${km.toFixed(1)} km`;
}
