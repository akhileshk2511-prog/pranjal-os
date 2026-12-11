// Price and rent bands by BHK from listing rows. Used on area and building pages ("based on Pranjal listings").
export interface BandInput {
  bhk: number | null;
  /** Sale price or monthly rent in paise. */
  amountPaise: number | null;
  carpetSqft?: number | null;
}

export interface Band {
  bhk: number;
  count: number;
  minPaise: number;
  maxPaise: number;
  medianPaise: number;
  medianPerSqftPaise: number | null;
}

/** Bands need at least `minCount` listings, otherwise the row is hidden (no misleading single-point "bands"). */
export function computeBands(rows: BandInput[], minCount = 2): Band[] {
  const by = new Map<number, BandInput[]>();
  for (const r of rows) {
    if (r.bhk == null || r.amountPaise == null || r.amountPaise <= 0) continue;
    const k = Math.min(Math.round(r.bhk), 5);
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  const median = (xs: number[]): number => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
  };
  const out: Band[] = [];
  for (const [bhk, list] of [...by.entries()].sort((a, b) => a[0] - b[0])) {
    if (list.length < minCount) continue;
    const amounts = list.map((l) => l.amountPaise!);
    const perSqft = list.filter((l) => l.carpetSqft && l.carpetSqft > 0).map((l) => Math.round(l.amountPaise! / l.carpetSqft!));
    out.push({
      bhk,
      count: list.length,
      minPaise: Math.min(...amounts),
      maxPaise: Math.max(...amounts),
      medianPaise: median(amounts),
      medianPerSqftPaise: perSqft.length ? median(perSqft) : null,
    });
  }
  return out;
}
