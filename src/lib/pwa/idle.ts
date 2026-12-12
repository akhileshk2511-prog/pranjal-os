'use client';
// Warms lazily loaded chunks once the page is idle, so a panel or dialog split out of the first load still opens
// instantly on the first click. Returns a cleanup for useEffect.
type Loader = () => Promise<unknown>;

export function idlePrefetch(...loaders: Loader[]): () => void {
  if (typeof window === 'undefined') return () => {};
  const run = () => {
    for (const l of loaders) void l().catch(() => {});
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(run, { timeout: 3000 });
    return () => w.cancelIdleCallback?.(id);
  }
  const t = setTimeout(run, 1500);
  return () => clearTimeout(t);
}
