'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/app/marketing/roi', label: 'ROI and spend' },
  { href: '/app/marketing/conversions', label: 'Conversions' },
  { href: '/app/marketing/audiences', label: 'Audiences' },
  { href: '/app/marketing/budgets', label: 'Budgets' },
  { href: '/app/marketing/nps', label: 'NPS' },
  { href: '/app/marketing/referrals', label: 'Referrals' },
];

export function MarketingTabs() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border px-4 md:px-6" aria-label="Marketing sections">
      {TABS.map((t) => {
        const on = path.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} prefetch aria-current={on ? 'page' : undefined}
            className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-ui', on ? 'border-primary font-medium text-fg' : 'border-transparent text-fg-muted hover:text-fg')}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
