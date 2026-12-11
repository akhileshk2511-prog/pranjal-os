'use client';
import { useEffect, useRef } from 'react';
import { hasModifier, isTypingTarget } from './is-typing';

export interface GlobalShortcutHandlers {
  openPalette: () => void;
  openShortcutSheet: () => void;
  toggleSidebar: () => void;
  /** G then key */
  go: (key: string) => boolean;
  /** C then key */
  create: (key: string) => boolean;
}

const SEQUENCE_MS = 1000;

/** Global keyboard layer for the admin app. Keyboard-triggered actions never animate. */
export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    let leader: 'g' | 'c' | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reset = () => {
      leader = null;
      if (timer) clearTimeout(timer);
    };

    function onKey(e: KeyboardEvent) {
      const h = ref.current;
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        h.openPalette();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'b') {
        e.preventDefault();
        h.toggleSidebar();
        return;
      }
      if (e.defaultPrevented || hasModifier(e) || isTypingTarget(e.target)) return;

      if (leader) {
        const l = leader;
        reset();
        const handled = l === 'g' ? h.go(key) : h.create(key);
        if (handled) e.preventDefault();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        h.openShortcutSheet();
        return;
      }
      if (e.key === '/') {
        const search = document.querySelector<HTMLElement>('[data-list-search]');
        if (search) {
          e.preventDefault();
          search.focus();
        }
        return;
      }
      if (key === 'g' || key === 'c') {
        // Record-level "C" (call) is handled by focused records, which call preventDefault first.
        leader = key;
        timer = setTimeout(reset, SEQUENCE_MS);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      reset();
    };
  }, []);
}
