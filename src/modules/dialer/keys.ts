// Keyboard map for the calling floor. Single keys only fire outside inputs (see lib/shortcuts/is-typing).
export const DIALER_KEYS = [
  { key: 'Space', label: 'Call or hang up' },
  { key: '1 to 9', label: 'Pick a disposition on the outcome form' },
  { key: 'Enter', label: 'Save outcome' },
  { key: 'N', label: 'Next lead (skip the wrap-up wait)' },
  { key: 'S', label: 'Skip this lead' },
  { key: 'B', label: 'Schedule a callback, then 1 to 4 for a time' },
  { key: 'Esc', label: 'Pause or resume the session' },
] as const;
