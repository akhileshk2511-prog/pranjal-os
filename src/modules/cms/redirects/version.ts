// Process-wide version counter for the redirect map. The proxy reloads its map when this changes, so an
// edit applies on the next request instead of after the refresh interval. Shared through globalThis.
const g = globalThis as unknown as { __posRedirectVersion?: number };

export function redirectVersion(): number {
  return g.__posRedirectVersion ?? 0;
}

export function bumpRedirectVersion(): void {
  g.__posRedirectVersion = (g.__posRedirectVersion ?? 0) + 1;
}
