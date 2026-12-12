// Developer helpers (dev ping and lead routes, on-screen sign-in codes, temporary passwords) are on in development.
// A production build can switch them on only for automated tests (CI runs the e2e suite against `next start`)
// with E2E_DEV_TOOLS=true, and never while LIVE_MODE=true.
export function devToolsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.NODE_ENV !== 'production') return true;
  return env.E2E_DEV_TOOLS === 'true' && env.LIVE_MODE !== 'true';
}
