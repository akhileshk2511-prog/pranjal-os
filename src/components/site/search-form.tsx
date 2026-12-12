import { BUDGETS, type Locality, type Purpose } from '@/modules/site/taxonomy';

const TABS: { value: Purpose; label: string }[] = [
  { value: 'buy', label: 'Buy' },
  { value: 'rent', label: 'Rent' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'new-projects', label: 'New projects' },
];

/**
 * Hero search. Plain HTML form (GET /api/search redirects to the canonical landing page), so it works
 * before and without JavaScript. Locality autocomplete is a native <datalist> of the embedded micro-markets.
 */
export function SearchForm({ localities, defaultPurpose = 'rent' }: { localities: Locality[]; defaultPurpose?: Purpose }) {
  return (
    <form action="/api/search" method="get" className="w-full rounded-3xl bg-white p-2.5 shadow-[0_30px_80px_-20px_rgb(1_27_48/0.45)] ring-1 ring-black/5 sm:p-3" role="search" aria-label="Search properties">
      <fieldset className="no-scrollbar mb-2 flex gap-1 overflow-x-auto rounded-2xl bg-ivory p-1">
        <legend className="sr-only">What are you looking for?</legend>
        {TABS.map((t) => (
          <label
            key={t.value}
            className="relative inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-xl px-4 text-ui font-semibold text-slate transition-all duration-200 hover:text-ink has-[:checked]:bg-white has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:shadow-focus"
          >
            <input type="radio" name="purpose" value={t.value} defaultChecked={t.value === defaultPurpose} className="sr-only" />
            {t.label}
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-1 p-1 sm:grid-cols-[2fr_1fr_1fr_auto] sm:gap-2">
        <label className="flex flex-col gap-1 rounded-2xl px-3 py-2 transition-colors focus-within:bg-ivory hover:bg-ivory/70 [&:first-child]:col-span-2 sm:[&:first-child]:col-span-1">
          <span className="eyebrow text-[0.6875rem] text-slate">Locality</span>
          <input
            name="q"
            list="site-localities"
            placeholder="Lokhandwala, Versova, Juhu..."
            autoComplete="off"
            className="min-h-9 bg-transparent text-body text-ink placeholder:text-neutral-400 focus-visible:outline-none"
          />
          <datalist id="site-localities">
            {localities.map((l) => (
              <option key={l.slug} value={l.name} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 rounded-2xl px-3 py-2 transition-colors focus-within:bg-ivory hover:bg-ivory/70">
          <span className="eyebrow text-[0.6875rem] text-slate">BHK</span>
          <select name="bhk" defaultValue="" className="min-h-9 cursor-pointer bg-transparent text-body text-ink focus-visible:outline-none">
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n === 5 ? '5+ BHK' : `${n} BHK`}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 rounded-2xl px-3 py-2 transition-colors focus-within:bg-ivory hover:bg-ivory/70">
          <span className="eyebrow text-[0.6875rem] text-slate">Budget</span>
          <select name="budget" defaultValue="" className="min-h-9 cursor-pointer bg-transparent text-body text-ink focus-visible:outline-none">
            <option value="">Any budget</option>
            <optgroup label="Monthly rent">
              {BUDGETS.rent.map((b) => (
                <option key={b.slug} value={`rent:${b.slug}`}>Rent {b.label}</option>
              ))}
            </optgroup>
            <optgroup label="Price">
              {BUDGETS.buy.map((b) => (
                <option key={b.slug} value={`buy:${b.slug}`}>Price {b.label}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <button type="submit" className="press group col-span-2 inline-flex min-h-14 items-center justify-center gap-2 self-stretch rounded-2xl sm:col-span-1 bg-crimson-600 px-7 text-body font-bold text-white transition-colors hover:bg-crimson-700 focus-visible:shadow-focus focus-visible:outline-none">
          <svg viewBox="0 0 24 24" className="size-5 transition-transform duration-300 group-hover:rotate-12" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></svg>
          Search
        </button>
      </div>
    </form>
  );
}
