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
    <form action="/api/search" method="get" className="w-full rounded-xl bg-white p-3 shadow-lg ring-1 ring-line sm:p-4" role="search" aria-label="Search properties">
      <fieldset className="mb-3 flex flex-wrap gap-1">
        <legend className="sr-only">What are you looking for?</legend>
        {TABS.map((t) => (
          <label
            key={t.value}
            className="relative inline-flex min-h-11 cursor-pointer items-center rounded-md px-4 text-ui font-semibold text-slate hover:text-ink has-[:checked]:bg-primary has-[:checked]:text-white has-[:focus-visible]:shadow-focus"
          >
            <input type="radio" name="purpose" value={t.value} defaultChecked={t.value === defaultPurpose} className="sr-only" />
            {t.label}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
        <label className="flex flex-col gap-1">
          <span className="text-caption font-semibold text-slate">Locality</span>
          <input
            name="q"
            list="site-localities"
            placeholder="Lokhandwala, Versova, Juhu..."
            autoComplete="off"
            className="min-h-11 rounded-md border border-line px-3 text-ui text-ink placeholder:text-neutral-400 focus-visible:border-primary focus-visible:shadow-focus focus-visible:outline-none"
          />
          <datalist id="site-localities">
            {localities.map((l) => (
              <option key={l.slug} value={l.name} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-caption font-semibold text-slate">BHK</span>
          <select name="bhk" defaultValue="" className="min-h-11 rounded-md border border-line bg-white px-3 text-ui text-ink focus-visible:shadow-focus focus-visible:outline-none">
            <option value="">Any</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n === 5 ? '5+ BHK' : `${n} BHK`}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-caption font-semibold text-slate">Budget</span>
          <select name="budget" defaultValue="" className="min-h-11 rounded-md border border-line bg-white px-3 text-ui text-ink focus-visible:shadow-focus focus-visible:outline-none">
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
        <button type="submit" className="min-h-11 self-end rounded-md bg-crimson-600 px-6 text-ui font-bold text-white hover:bg-crimson-700 focus-visible:shadow-focus focus-visible:outline-none">
          Search
        </button>
      </div>
    </form>
  );
}
