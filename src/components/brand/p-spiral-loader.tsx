import Image from 'next/image';
import { cn } from '@/lib/utils';

/** Page-level loader for waits over 1 s. Skeletons are the default; use this rarely. */
export function PSpiralLoader({ size = 48, label = 'Loading', className }: { size?: number; label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('inline-flex flex-col items-center gap-2', className)}>
      <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg className="p-loader-arc absolute inset-0" viewBox="0 0 48 48" aria-hidden>
          <circle cx="24" cy="24" r="22" fill="none" stroke="var(--color-brand-100)" strokeWidth="2" />
          <path d="M24 2 a22 22 0 0 1 22 22" fill="none" stroke="var(--color-brand-600)" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className="inline-flex rounded-full bg-white p-1.5" style={{ width: size * 0.62, height: size * 0.62 }}>
          <Image src="/brand/PranjalProperties_icon_P.png" alt="" width={1274} height={1235} className="h-full w-auto object-contain" />
        </span>
      </span>
      <span className="text-ui-sm text-fg-muted">{label}</span>
    </div>
  );
}
