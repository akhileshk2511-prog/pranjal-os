'use client';
// Fetches the map tiles only when the map is about to scroll into view, so they never compete with
// the hero photo for bandwidth.
import { useEffect, useRef, useState } from 'react';

export function MapTiles({ tiles, size, style }: { tiles: { key: string; src: string; left: number; top: number }[]; size: number; style: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) {
        setShow(true);
        io.disconnect();
      }
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="absolute" style={style} aria-hidden>
      {show &&
        tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element -- static map tiles, not optimisable images
          <img key={t.key} src={t.src} alt="" width={size} height={size} decoding="async" className="absolute max-w-none" style={{ left: t.left, top: t.top }} />
        ))}
    </div>
  );
}
