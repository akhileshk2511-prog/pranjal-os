'use client';
// Rendered only when the visitor opens Map view (?view=map). MapLibre loads lazily from here, never on first paint.
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ListingsMap, type MapPoint } from '@/components/app/map';

export function MapIsland({ points }: { points: MapPoint[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <ListingsMap
      points={points}
      selectedId={selected}
      onSelect={(id) => {
        setSelected(id);
        const p = points.find((x) => x.id === id);
        if (p?.href) router.push(p.href);
      }}
      className="h-full min-h-[60vh] w-full rounded-lg"
      aria-label="Map of listings"
    />
  );
}
