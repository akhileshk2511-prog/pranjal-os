'use client';
// Listing gallery: hero image (server-rendered, preloaded as LCP), tabs and a fullscreen lightbox.
// Kept dependency-free: a native <dialog>, a few buttons and next/image.
import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicPhoto } from './types';

type Tab = 'photos' | 'floor' | 'video' | 'map';

export interface GalleryProps {
  title: string;
  photos: PublicPhoto[];
  floorPlans: PublicPhoto[];
  videoUrl: string | null;
  tourUrl: string | null;
  hasMap: boolean;
}

const HERO_SIZES = '(min-width: 1024px) 760px, 100vw';

export function Gallery({ title, photos, floorPlans, videoUrl, tourUrl, hasMap }: GalleryProps) {
  const [tab, setTab] = useState<Tab>('photos');
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const items = tab === 'floor' ? floorPlans : photos;
  const current = items[Math.min(index, Math.max(items.length - 1, 0))];

  const open = (i: number) => {
    setIndex(i);
    dialog.current?.showModal();
  };
  const step = useCallback((d: number) => setIndex((i) => (items.length ? (i + d + items.length) % items.length : 0)), [items.length]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [step]);

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'photos', label: `Photos (${photos.length})`, show: true },
    { id: 'floor', label: 'Floor plan', show: floorPlans.length > 0 },
    { id: 'video', label: tourUrl && !videoUrl ? '3D tour' : 'Video', show: Boolean(videoUrl || tourUrl) },
    { id: 'map', label: 'Map', show: hasMap },
  ];

  const hero = photos[0];
  return (
    <section aria-label="Photos and media" className="space-y-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-neutral-100 sm:aspect-[16/10]">
        {tab === 'video' && (videoUrl || tourUrl) ? (
          <iframe
            src={(videoUrl ?? tourUrl) as string}
            title={`Video of ${title}`}
            className="absolute inset-0 size-full"
            loading="lazy"
            allow="fullscreen; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        ) : tab === 'floor' && floorPlans[0] ? (
          <button type="button" onClick={() => open(0)} className="absolute inset-0 bg-white" aria-label="Open floor plan full screen">
            <Image src={floorPlans[0].src} alt={floorPlans[0].alt} fill sizes={HERO_SIZES} quality={75} className="object-contain" />
          </button>
        ) : hero ? (
          <button type="button" onClick={() => open(0)} className="absolute inset-0" aria-label={`Open ${photos.length} photos full screen`}>
            <Image
              src={hero.src}
              alt={hero.alt}
              fill
              sizes={HERO_SIZES}
              quality={60}
              preload
              fetchPriority="high"
              placeholder={hero.blur ? 'blur' : 'empty'}
              blurDataURL={hero.blur ?? undefined}
              className="object-cover"
            />
            {!hero.isActualPhoto && (
              <span className="absolute bottom-2 right-2 rounded-sm bg-black/60 px-1.5 py-0.5 text-caption text-white">Representative image</span>
            )}
          </button>
        ) : (
          <div className="flex h-full items-center justify-center text-ui-sm text-slate">Photos coming soon</div>
        )}
      </div>

      {photos.length > 1 && tab === 'photos' && (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-label="More photos">
          {photos.slice(1, 7).map((p, i) => (
            <li key={p.src} className="relative aspect-[4/3] overflow-hidden rounded-md bg-neutral-100">
              <button type="button" onClick={() => open(i + 1)} className="absolute inset-0" aria-label={`Open photo ${i + 2}: ${p.alt}`}>
                <Image src={p.src} alt="" fill sizes="(min-width: 640px) 120px, 25vw" quality={60} className="object-cover" />
                {i === 5 && photos.length > 7 && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-ui-sm font-semibold text-white">+{photos.length - 7}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="group" aria-label="Media" className="flex flex-wrap gap-2">
        {tabs
          .filter((t) => t.show)
          .map((t) =>
            t.id === 'map' ? (
              <a key={t.id} href="#location" className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-ui-sm font-semibold text-ink hover:bg-neutral-50">
                {t.label}
              </a>
            ) : (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setIndex(0);
                }}
                className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-ui-sm font-semibold text-ink hover:bg-neutral-50 aria-pressed:border-primary aria-pressed:bg-brand-50 aria-pressed:text-primary"
              >
                {t.label}
              </button>
            ),
          )}
      </div>

      <dialog
        ref={dialog}
        aria-label={`${title}: photo ${index + 1} of ${items.length}`}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-black/95 p-0 text-white backdrop:bg-black/80"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        {current && (
          <div className="relative flex h-full flex-col">
            <div className="flex items-center justify-between p-3 text-ui-sm">
              <span aria-live="polite">
                {index + 1} / {items.length}
                {current.caption ? ` · ${current.caption}` : ''}
              </span>
              <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 min-w-11 rounded-md px-3 font-semibold hover:bg-white/10" autoFocus>
                Close
              </button>
            </div>
            <div className="relative flex-1">
              <Image src={current.src} alt={current.alt} fill sizes="100vw" quality={75} className="object-contain" />
            </div>
            {items.length > 1 && (
              <div className="flex justify-between p-3">
                <button type="button" onClick={() => step(-1)} className="min-h-11 rounded-md px-4 font-semibold hover:bg-white/10" aria-label="Previous photo">
                  Previous
                </button>
                <button type="button" onClick={() => step(1)} className="min-h-11 rounded-md px-4 font-semibold hover:bg-white/10" aria-label="Next photo">
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}
