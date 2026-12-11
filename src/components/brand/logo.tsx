import Image from 'next/image';
import { cn } from '@/lib/utils';

/**
 * Pranjal Properties logo. Files are used as supplied: never recoloured, cropped or stretched.
 * The crimson wordmark only sits on white or very light surfaces; in dark mode use variant="icon",
 * which renders the "P" icon on a white rounded tile.
 */
export function Logo({
  variant = 'full',
  className,
  height = 32,
  priority = false,
}: {
  variant?: 'full' | 'icon';
  className?: string;
  height?: number;
  priority?: boolean;
}) {
  if (variant === 'icon') {
    return (
      <span
        className={cn('inline-flex shrink-0 items-center justify-center rounded-sm bg-white p-1 shadow-xs', className)}
        style={{ width: height, height }}
      >
        <Image
          src="/brand/PranjalProperties_icon_P.png"
          alt="Pranjal Properties"
          width={1274}
          height={1235}
          priority={priority}
          className="h-full w-auto object-contain"
          sizes={`${height}px`}
        />
      </span>
    );
  }
  const width = Math.round((height * 2172) / 724);
  return (
    <Image
      src="/brand/PranjalProperties_logo_full.png"
      alt="Pranjal Properties"
      width={2172}
      height={724}
      priority={priority}
      className={cn('w-auto object-contain', className)}
      style={{ height, width }}
      sizes={`${width}px`}
    />
  );
}

/** Full logo that stays legible in dark mode by sitting on a light chip. */
export function LogoOnSurface({ height = 28, className }: { height?: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-sm px-1.5 py-1 dark:bg-white', className)}>
      <Logo height={height} />
    </span>
  );
}
