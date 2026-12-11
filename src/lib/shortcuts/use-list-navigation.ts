'use client';
import { useCallback, useEffect, useState } from 'react';
import { hasModifier, isTypingTarget } from './is-typing';

/**
 * J/K row navigation for any record list. Enter opens, Esc clears, X toggles selection.
 * Lists render `data-active` on the active row and scroll it into view.
 */
export function useListNavigation({
  count,
  onOpen,
  onToggleSelect,
  onEscape,
  enabled = true,
}: {
  count: number;
  onOpen?: (index: number) => void;
  onToggleSelect?: (index: number) => void;
  onEscape?: () => void;
  enabled?: boolean;
}) {
  const [active, setActive] = useState(-1);

  const move = useCallback(
    (delta: number) => setActive((i) => (count === 0 ? -1 : Math.min(count - 1, Math.max(0, i + delta)))),
    [count],
  );

  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || hasModifier(e) || isTypingTarget(e.target)) return;
      switch (e.key) {
        case 'j':
        case 'ArrowDown':
          e.preventDefault();
          move(1);
          break;
        case 'k':
        case 'ArrowUp':
          e.preventDefault();
          move(-1);
          break;
        case 'Enter':
          if (active >= 0 && onOpen) {
            e.preventDefault();
            onOpen(active);
          }
          break;
        case 'x':
          if (active >= 0 && onToggleSelect) {
            e.preventDefault();
            onToggleSelect(active);
          }
          break;
        case 'Escape':
          onEscape?.();
          break;
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, active, move, onOpen, onToggleSelect, onEscape]);

  return { active, setActive };
}
