'use client';
// Loads S3's EMI and stamp duty calculators only when they scroll near the viewport.
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const EmiCalculator = dynamic(() => import('@/components/site/content/calculators').then((m) => m.EmiCalculator), { ssr: false });
const StampDutyCalculator = dynamic(() => import('@/components/site/content/calculators').then((m) => m.StampDutyCalculator), { ssr: false });

export function LazyCalculators({ priceRupees }: { priceRupees: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShow(true);
          io.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="grid min-h-[28rem] gap-4 lg:grid-cols-2">
      {show ? (
        <>
          <EmiCalculator price={priceRupees} compact />
          <StampDutyCalculator price={priceRupees} compact />
        </>
      ) : (
        <p className="text-ui-sm text-slate">Loading calculators</p>
      )}
    </div>
  );
}
