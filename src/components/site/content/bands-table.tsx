import type { Band } from '@/lib/calculators/bands';
import { formatDate, formatINRCompact, formatPerSqft, formatRent } from '@/lib/format';

/** Price or rent bands by BHK, computed live from Pranjal's listings. Hidden when there is too little data. */
export function BandsTable({ bands, kind, asOf, caption }: { bands: Band[]; kind: 'rent' | 'sale'; asOf: string; caption: string }) {
  if (!bands.length) {
    return <p className="text-slate">Not enough live {kind === 'rent' ? 'rentals' : 'homes for sale'} here yet to show a fair range. Ask us for recent figures.</p>;
  }
  const fmt = (p: number) => (kind === 'rent' ? formatRent(p) : formatINRCompact(p));
  return (
    <div className="overflow-x-auto rounded-3xl bg-white ring-1 ring-sand-line">
      <table className="w-full text-left tabular-nums">
        <caption className="caption-bottom px-5 py-4 text-left text-ui-sm text-slate">
          {caption}. Based on Pranjal listings live on {formatDate(asOf)}.
        </caption>
        <thead className="bg-ivory text-ui-sm text-slate">
          <tr>
            <th scope="col" className="eyebrow px-5 py-4 font-bold">Size</th>
            <th scope="col" className="eyebrow px-5 py-4 font-bold">Range</th>
            <th scope="col" className="eyebrow px-5 py-4 font-bold">Typical</th>
            {kind === 'sale' ? <th scope="col" className="eyebrow px-5 py-4 font-bold">Per sq ft (carpet)</th> : null}
            <th scope="col" className="eyebrow px-5 py-4 font-bold">Homes</th>
          </tr>
        </thead>
        <tbody>
          {bands.map((b) => (
            <tr key={b.bhk} className="border-t border-sand-line transition-colors hover:bg-ivory/60">
              <th scope="row" className="px-5 py-4 font-display font-semibold text-ink">{b.bhk >= 5 ? '5+ BHK' : `${b.bhk} BHK`}</th>
              <td className="px-5 py-4">{fmt(b.minPaise)} to {fmt(b.maxPaise)}</td>
              <td className="px-5 py-4 font-display text-body font-bold text-crimson-600">{fmt(b.medianPaise)}</td>
              {kind === 'sale' ? <td className="px-5 py-4">{b.medianPerSqftPaise ? formatPerSqft(b.medianPerSqftPaise) : 'n/a'}</td> : null}
              <td className="px-5 py-4">{b.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
