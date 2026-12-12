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

const HERO_SIZES = '(min-width: 1280px) 620px, (min-width: 1024px) 50vw, 100vw';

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
  const mosaic = photos.slice(1, 5);
  const showMosaic = tab === 'photos' && mosaic.length > 0;
  const tabBtn =
    'inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-ui-sm font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none';
  return (
    <section aria-label="Photos and media" className="space-y-3">
      <div className={`grid gap-2 ${showMosaic ? 'lg:grid-cols-4 lg:grid-rows-2' : ''} lg:h-[clamp(360px,46vw,520px)]`}>
        <div
          className={`group relative aspect-[4/3] overflow-hidden rounded-3xl bg-sand sm:aspect-[16/10] lg:aspect-auto ${showMosaic ? 'lg:col-span-2 lg:row-span-2 lg:rounded-r-lg' : 'lg:h-full'}`}
        >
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
                className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/40 to-transparent" />
              {!hero.isActualPhoto && (
                <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-caption text-white backdrop-blur">Representative image</span>
              )}
              {photos.length > 1 && (
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-ui-sm font-semibold text-ink shadow-sm lg:hidden">
                  <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="12" cy="12" r="3" /></svg>
                  1 / {photos.length}
                </span>
              )}
            </button>
          ) : (
            <div className="flex h-full items-center justify-center text-ui-sm text-slate">Photos coming soon</div>
          )}
        </div>

        {showMosaic && (
          <ul className="hidden lg:col-span-2 lg:row-span-2 lg:grid lg:grid-cols-2 lg:grid-rows-2 lg:gap-2" aria-label="More photos">
            {mosaic.map((p, i) => {
              const last = i === mosaic.length - 1;
              const corner = i === 1 ? 'rounded-tr-3xl' : i === 3 ? 'rounded-br-3xl' : '';
              return (
                <li key={p.src} className={`group relative overflow-hidden rounded-lg bg-sand ${corner} ${mosaic.length === 1 ? 'col-span-2 row-span-2 rounded-r-3xl' : mosaic.length === 2 ? 'row-span-2' : mosaic.length === 3 && i === 0 ? 'row-span-2' : ''}`}>
                  <button type="button" onClick={() => open(i + 1)} className="absolute inset-0" aria-label={`Open photo ${i + 2}: ${p.alt}`}>
                    <Image src={p.src} alt="" fill sizes="(min-width: 1280px) 220px, 18vw" quality={60} className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
                    {last && photos.length > 1 && (
                      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-ui-sm font-semibold text-ink shadow-sm">
                        <svg viewBox="0 0 24 24" className="size-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>
                        All {photos.length} photos
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {photos.length > 1 && tab === 'photos' && (
        <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:hidden" aria-label="More photos">
          {photos.slice(1).map((p, i) => (
            <li key={p.src} className="relative aspect-[4/3] w-[42%] shrink-0 snap-start overflow-hidden rounded-2xl bg-sand sm:w-[28%]">
              <button type="button" onClick={() => open(i + 1)} className="absolute inset-0" aria-label={`Open photo ${i + 2}: ${p.alt}`}>
                <Image src={p.src} alt="" fill sizes="(min-width: 640px) 28vw, 42vw" quality={60} className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="group" aria-label="Media" className="no-scrollbar flex gap-1 overflow-x-auto">
        <div className="flex gap-1 rounded-full bg-ivory p-1 ring-1 ring-sand-line">
          {tabs
            .filter((t) => t.show)
            .map((t) =>
              t.id === 'map' ? (
                <a key={t.id} href="#location" className={`${tabBtn} text-slate hover:text-ink`}>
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
                  className={`${tabBtn} text-slate hover:text-ink aria-pressed:bg-white aria-pressed:text-ink aria-pressed:shadow-sm`}
                >
                  {t.label}
                </button>
              ),
            )}
        </div>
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
              <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 min-w-11 rounded-full bg-white/10 px-4 font-semibold hover:bg-white/20" autoFocus>
                Close
              </button>
            </div>
            <div className="relative flex-1">
              <Image src={current.src} alt={current.alt} fill sizes="100vw" quality={75} className="object-contain" />
            </div>
            {items.length > 1 && (
              <div className="flex justify-between p-3">
                <button type="button" onClick={() => step(-1)} className="min-h-11 rounded-full bg-white/10 px-5 font-semibold hover:bg-white/20" aria-label="Previous photo">
                  Previous
                </button>
                <button type="button" onClick={() => step(1)} className="min-h-11 rounded-full bg-white/10 px-5 font-semibold hover:bg-white/20" aria-label="Next photo">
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
