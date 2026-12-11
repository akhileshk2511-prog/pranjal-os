'use client';
// Lazy wrapper: MapLibre (about 250 KB) loads only on routes that render a map, never on the server.
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';
import type { ListingsMapProps } from './listings-map';

export const ListingsMap = dynamic<ListingsMapProps>(() => import('./listings-map'), {
  ssr: false,
  loading: () => <Skeleton className="h-full min-h-80 w-full rounded-lg" aria-label="Loading map" />,
});
