'use client';
// Share (native sheet or copy link) and Save (kept on this device only).
import { useState, useSyncExternalStore } from 'react';

const KEY = 'pp_saved';
const listeners = new Set<() => void>();
function readSaved(): string {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}

const btn =
  'press inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-ui-sm font-semibold text-ink ring-1 ring-sand-line transition-colors hover:bg-ivory focus-visible:shadow-focus focus-visible:outline-none aria-pressed:bg-crimson-50 aria-pressed:ring-crimson-100';

export function ShareSave({ code, title, url }: { code: string; title: string; url: string }) {
  const raw = useSyncExternalStore(subscribe, readSaved, () => '[]');
  const saved = (JSON.parse(raw) as string[]).includes(code);
  const [copied, setCopied] = useState(false);

  const toggle = () => {
    const list = new Set(JSON.parse(readSaved()) as string[]);
    if (list.has(code)) list.delete(code);
    else list.add(code);
    try {
      localStorage.setItem(KEY, JSON.stringify([...list]));
    } catch {
      /* private mode: nothing to keep */
    }
    listeners.forEach((l) => l());
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        /* cancelled: fall through to copy */
      }
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex gap-2">
      <button type="button" onClick={share} className={btn}>
        <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13" /></svg>
        <span aria-live="polite">{copied ? 'Link copied' : 'Share'}</span>
      </button>
      <button type="button" onClick={toggle} aria-pressed={saved} className={btn}>
        <svg aria-hidden viewBox="0 0 24 24" className={`size-4 ${saved ? 'fill-crimson-600 text-crimson-600' : ''}`} fill="none" stroke="currentColor" strokeWidth="2"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z" /></svg>
        {saved ? 'Saved' : 'Save'}
      </button>
    </div>
  );
}
