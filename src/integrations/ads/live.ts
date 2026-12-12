/** Real network calls happen only when LIVE_MODE=true AND the provider's keys are set. */
export function isLive(...envKeys: string[]): boolean {
  return process.env.LIVE_MODE === 'true' && envKeys.every((k) => !!process.env[k]);
}
