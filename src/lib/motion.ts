// Motion tokens (design-system.md section 5). Use with `motion/react` in the admin app only.
export const spring = {
  snappy: { type: 'spring', stiffness: 1400, damping: 67 },
  default: { type: 'spring', stiffness: 700, damping: 48 },
  gentle: { type: 'spring', stiffness: 300, damping: 31 },
  effects: { type: 'spring', stiffness: 1600, damping: 80 },
  drag: { type: 'spring', bounce: 0.15, visualDuration: 0.3 },
} as const;

export const duration = { micro: 0.1, fast: 0.15, panel: 0.18, base: 0.2, moderate: 0.25, slow: 0.3 } as const;
export const ease = {
  out: [0.23, 1, 0.32, 1],
  inOut: [0.77, 0, 0.175, 1],
  standard: [0.2, 0, 0, 1],
} as const;
