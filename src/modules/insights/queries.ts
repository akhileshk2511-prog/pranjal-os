// Market insights from our own listings (not portal or registry data): per micro-market asking prices, rents,
// stock and time on market, and a 12 month trend. Live listings are available, on hold or under offer.
import 'server-only';
import { sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth/types';
import { changePct, median, rentPerSqftPaise } from './rules';

export interface MarketRow {
  id: string;
  name: string;
  slug: string;
  liveSale: number;
  liveRent: number;
  medianSalePerSqftPaise: number | null;
  medianRentPerSqftPaise: number | null;
  medianRentPaise: number | null;
  medianDaysListed: number | null;
  closed90d: number;
  priceDrops90d: number;
}

export interface TrendRow {
  month: string; // YYYY-MM
  newSale: number;
  newRent: number;
  medianSalePerSqftPaise: number | null;
  medianRentPerSqftPaise: number | null;
}

export interface InsightsData {
  markets: MarketRow[];
  trend: TrendRow[];
  totals: { liveSale: number; liveRent: number; medianSalePerSqftPaise: number | null; medianRentPerSqftPaise: number | null; salePerSqftChangePct: number | null };
  marketId: string | null;
}

interface Raw {
  mm: string;
  name: string;
  slug: string;
  type: string;
  status: string;
  ppsf: string | number | null;
  rent: string | number | null;
  carpet: string | number | null;
  listed: Date;
  closed: boolean;
  drop: boolean;
  month: string;
}

const LIVE = new Set(['available', 'on_hold', 'under_offer']);
const isRent = (t: string) => t === 'rent' || t === 'lease';

export async function marketInsights(s: Session, marketId: string | null): Promise<InsightsData> {
  const mm = marketId && /^[0-9a-f-]{36}$/i.test(marketId) ? marketId : null;
  const rows = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) =>
    (await tx.execute(sql`
      select m.id as mm, m.name, m.slug, l.listing_type::text as type, l.status::text as status,
        l.price_per_sqft_paise as ppsf, l.rent_paise_monthly as rent, l.carpet_sqft as carpet,
        coalesce(l.published_at, l.created_at) as listed,
        (l.status in ('sold', 'rented') and l.updated_at > now() - interval '90 days') as closed,
        (l.price_changed_at > now() - interval '90 days' and l.previous_price_paise is not null and l.price_paise < l.previous_price_paise) as drop,
        to_char(coalesce(l.published_at, l.created_at) at time zone 'Asia/Kolkata', 'YYYY-MM') as month
      from listings l join micro_markets m on m.id = l.micro_market_id
      where l.deleted_at is null and l.status <> 'draft'`)) as unknown as Raw[],
  );
  const now = Date.now();
  const byMarket = new Map<string, Raw[]>();
  for (const r of rows) byMarket.set(r.mm, [...(byMarket.get(r.mm) ?? []), r]);
  const salePsf = (list: Raw[]) => list.filter((r) => !isRent(r.type) && r.ppsf != null).map((r) => Number(r.ppsf));
  const rentPsf = (list: Raw[]) => list.filter((r) => isRent(r.type)).map((r) => rentPerSqftPaise(r.rent == null ? null : Number(r.rent), r.carpet == null ? null : Number(r.carpet))).filter((x): x is number => x != null);
  const markets: MarketRow[] = [...byMarket.values()]
    .map((list) => {
      const live = list.filter((r) => LIVE.has(r.status));
      return {
        id: list[0]!.mm,
        name: list[0]!.name,
        slug: list[0]!.slug,
        liveSale: live.filter((r) => !isRent(r.type)).length,
        liveRent: live.filter((r) => isRent(r.type)).length,
        medianSalePerSqftPaise: median(salePsf(live)),
        medianRentPerSqftPaise: median(rentPsf(live)),
        medianRentPaise: median(live.filter((r) => isRent(r.type) && r.rent != null).map((r) => Number(r.rent))),
        medianDaysListed: median(live.map((r) => Math.max(0, Math.floor((now - new Date(r.listed).getTime()) / 86_400_000)))),
        closed90d: list.filter((r) => r.closed).length,
        priceDrops90d: list.filter((r) => r.drop).length,
      };
    })
    .sort((a, b) => b.liveSale + b.liveRent - (a.liveSale + a.liveRent) || a.name.localeCompare(b.name));

  const scope = mm ? rows.filter((r) => r.mm === mm) : rows;
  const months: string[] = [];
  const d = new Date();
  for (let i = 11; i >= 0; i--) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    months.push(`${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const trend: TrendRow[] = months.map((month) => {
    const inMonth = scope.filter((r) => r.month === month);
    return {
      month,
      newSale: inMonth.filter((r) => !isRent(r.type)).length,
      newRent: inMonth.filter((r) => isRent(r.type)).length,
      medianSalePerSqftPaise: median(salePsf(inMonth)),
      medianRentPerSqftPaise: median(rentPsf(inMonth)),
    };
  });
  const liveScope = scope.filter((r) => LIVE.has(r.status));
  const withPrice = trend.filter((t) => t.medianSalePerSqftPaise != null);
  return {
    markets,
    trend,
    marketId: mm,
    totals: {
      liveSale: liveScope.filter((r) => !isRent(r.type)).length,
      liveRent: liveScope.filter((r) => isRent(r.type)).length,
      medianSalePerSqftPaise: median(salePsf(liveScope)),
      medianRentPerSqftPaise: median(rentPsf(liveScope)),
      salePerSqftChangePct: withPrice.length >= 2 ? changePct(withPrice[0]!.medianSalePerSqftPaise, withPrice[withPrice.length - 1]!.medianSalePerSqftPaise) : null,
    },
  };
}
