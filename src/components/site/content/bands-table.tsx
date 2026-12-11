import type { Band } from '@/lib/calculators/bands';
import { formatDate, formatINRCompact, formatPerSqft, formatRent } from '@/lib/format';

/** Price or rent bands by BHK, computed live from Pranjal's listings. Hidden when there is too little data. */
export function BandsTable({ bands, kind, asOf, caption }: { bands: Band[]; kind: 'rent' | 'sale'; asOf: string; caption: string }) {
  if (!bands.length) {
    return <p className="text-slate">Not enough live {kind === 'rent' ? 'rentals' : 'homes for sale'} here yet to show a fair range. Ask us for recent figures.</p>;
  }
  const fmt = (p: number) => (kind === 'rent' ? formatRent(p) : formatINRCompact(p));
  return (
    <div className="overflow-x-auto rounded-2xl border border-line">
      <table className="w-full text-left tabular-nums">
        <caption className="px-4 pt-3 text-left text-ui-sm text-slate">
          {caption}. Based on Pranjal listings live on {formatDate(asOf)}.
        </caption>
        <thead className="text-ui-sm text-slate">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">Size</th>
            <th scope="col" className="px-4 py-2 font-medium">Range</th>
            <th scope="col" className="px-4 py-2 font-medium">Typical</th>
            {kind === 'sale' ? <th scope="col" className="px-4 py-2 font-medium">Per sq ft (carpet)</th> : null}
            <th scope="col" className="px-4 py-2 font-medium">Homes</th>
          </tr>
        </thead>
        <tbody>
          {bands.map((b) => (
            <tr key={b.bhk} className="border-t border-line">
              <th scope="row" className="px-4 py-3 font-medium text-ink">{b.bhk >= 5 ? '5+ BHK' : `${b.bhk} BHK`}</th>
              <td className="px-4 py-3">{fmt(b.minPaise)} to {fmt(b.maxPaise)}</td>
              <td className="px-4 py-3 font-semibold text-ink">{fmt(b.medianPaise)}</td>
              {kind === 'sale' ? <td className="px-4 py-3">{b.medianPerSqftPaise ? formatPerSqft(b.medianPerSqftPaise) : 'n/a'}</td> : null}
              <td className="px-4 py-3">{b.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
