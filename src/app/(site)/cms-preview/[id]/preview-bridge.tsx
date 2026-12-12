'use client';
// Preview only: tells the builder which block was clicked, highlights the selected block, keeps the
// scroll position across reloads and stops links from navigating away inside the frame.
import * as React from 'react';

const KEY = 'cms-preview-scroll';

export function PreviewBridge() {
  React.useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) window.scrollTo(0, Number(saved));
    const onScroll = () => sessionStorage.setItem(KEY, String(window.scrollY));
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('a')) e.preventDefault();
      const el = target.closest<HTMLElement>('[data-block-id]');
      if (el && window.parent !== window) window.parent.postMessage({ type: 'cms:select', id: el.dataset.blockId }, window.location.origin);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const data = e.data as { type?: string; id?: string };
      if (data?.type !== 'cms:highlight') return;
      document.querySelectorAll<HTMLElement>('[data-block-id]').forEach((n) => {
        const on = n.dataset.blockId === data.id;
        n.dataset.selected = String(on);
        if (on && data.id) n.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('click', onClick, true);
    window.addEventListener('message', onMessage);
    window.parent?.postMessage({ type: 'cms:ready' }, window.location.origin);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('message', onMessage);
    };
  }, []);
  return null;
}
