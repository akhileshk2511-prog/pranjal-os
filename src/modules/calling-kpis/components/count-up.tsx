'use client';
// Animated number for the wallboard. Counts from the previous value to the new one; instant with reduced motion.
import * as React from 'react';
import { useReducedMotion } from 'motion/react';

export function CountUp({ value, format = (n) => n.toLocaleString('en-IN'), durationMs = 600, className }: { value: number; format?: (n: number) => string; durationMs?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = React.useState(value);
  const from = React.useRef(value);
  React.useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, reduce, durationMs]);
  return (
    <span className={className} data-value={value}>
      {format(shown)}
    </span>
  );
}
