import Link from 'next/link';
import { RATE_SOURCES, RATES_CHECKED_ON } from '@/lib/calculators/sources';
import { CALCULATORS } from './data';

export function RelatedCalculators({ current }: { current: string }) {
  return (
    <nav aria-label="Other calculators" className="mt-16 rounded-3xl bg-ivory p-6 ring-1 ring-sand-line sm:p-8">
      <h2 className="eyebrow text-slate">Other calculators</h2>
      <ul className="mt-4 flex flex-wrap gap-2">
        {CALCULATORS.filter((c) => c.slug !== current).map((c) => (
          <li key={c.slug}>
            <Link href={`/calculators/${c.slug}`} prefetch={false} className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-ui font-semibold text-ink ring-1 ring-sand-line transition-colors hover:bg-navy hover:text-white">{c.title}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function RateSources() {
  return (
    <div className="mt-6 text-ui-sm text-slate">
      <p>Rates checked on {RATES_CHECKED_ON}. Sources:</p>
      <ul className="mt-1 list-disc pl-5">
        {RATE_SOURCES.map((s) => <li key={s.url}><a href={s.url} rel="noopener nofollow" target="_blank" className="underline">{s.label}</a></li>)}
      </ul>
    </div>
  );
}
