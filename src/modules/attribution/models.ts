// Pure attribution: classify touches into channels, split credit by model, roll up cost and ROI.
export type AttributionModel = 'first_touch' | 'last_touch' | 'linear' | 'position_based';

export const MODEL_LABEL: Record<AttributionModel, string> = {
  first_touch: 'First touch',
  last_touch: 'Last touch',
  linear: 'Linear',
  position_based: 'Position based (40/20/40)',
};

export const isModel = (v: string | undefined | null): v is AttributionModel => !!v && v in MODEL_LABEL;

/** Credit per touch, in order, summing to 1. */
export function weights(n: number, model: AttributionModel): number[] {
  if (n <= 0) return [];
  if (n === 1) return [1];
  const w = new Array<number>(n).fill(0);
  switch (model) {
    case 'first_touch':
      w[0] = 1;
      return w;
    case 'last_touch':
      w[n - 1] = 1;
      return w;
    case 'linear':
      return w.map(() => 1 / n);
    case 'position_based': {
      if (n === 2) return [0.5, 0.5];
      const mid = 0.2 / (n - 2);
      return w.map((_, i) => (i === 0 || i === n - 1 ? 0.4 : mid));
    }
  }
}

export type Channel = 'meta' | 'google' | '99acres' | 'magicbricks' | 'housing' | 'nobroker' | 'print' | 'hoarding' | 'website' | 'referral' | 'walk_in' | 'partner' | 'calling' | 'other';

export const CHANNEL_LABEL: Record<Channel, string> = {
  meta: 'Meta (Facebook, Instagram)', google: 'Google Ads', '99acres': '99acres', magicbricks: 'MagicBricks', housing: 'Housing.com',
  nobroker: 'NoBroker', print: 'Print', hoarding: 'Hoardings', website: 'Website and SEO', referral: 'Referrals', walk_in: 'Walk-ins',
  partner: 'Partners', calling: 'Calling', other: 'Other',
};

export const SPEND_PLATFORMS = ['meta', 'google', '99acres', 'magicbricks', 'housing', 'nobroker', 'print', 'hoarding', 'other'] as const;
export type SpendPlatform = (typeof SPEND_PLATFORMS)[number];

/** A touch's channel from its UTM source or click id, or the lead source name when there is no UTM. */
export function channelOf(t: { utmSource?: string | null; utmMedium?: string | null; fbclid?: string | null; gclid?: string | null; sourceName?: string | null }): Channel {
  if (t.fbclid) return 'meta';
  if (t.gclid) return 'google';
  const s = `${t.utmSource ?? ''} ${t.sourceName ?? ''}`.toLowerCase();
  if (/facebook|instagram|\bfb\b|\big\b|meta|click-to-whatsapp|ctwa/.test(s)) return 'meta';
  if (/google|adwords|youtube/.test(s)) return 'google';
  if (/99acres/.test(s)) return '99acres';
  if (/magicbricks/.test(s)) return 'magicbricks';
  if (/housing/.test(s)) return 'housing';
  if (/nobroker/.test(s)) return 'nobroker';
  if (/print|newspaper|times/.test(s)) return 'print';
  if (/hoarding|outdoor/.test(s)) return 'hoarding';
  if (/referral/.test(s)) return 'referral';
  if (/walk-in|walk_in|kiosk/.test(s)) return 'walk_in';
  if (/co-broker|channel partner|partner/.test(s)) return 'partner';
  if (/call|missed/.test(s)) return 'calling';
  if (/website|organic|seo|embedded form|direct|tracking email|api|whatsapp/.test(s)) return 'website';
  return 'other';
}

export interface LeadJourney {
  touches: { channel: Channel; campaignId: string | null }[];
  visits: number;
  bookings: number;
  revenuePaise: number;
}

export interface RoiRow {
  key: string;
  leads: number;
  visits: number;
  bookings: number;
  revenuePaise: number;
  spendPaise: number;
  costPerLeadPaise: number | null;
  costPerVisitPaise: number | null;
  costPerBookingPaise: number | null;
  /** (revenue - spend) / spend, as a fraction. Null without spend. */
  roi: number | null;
}

/** Credits each lead's outcomes to the keys of its touches (channel or campaign), then adds spend. */
export function rollUp(journeys: LeadJourney[], model: AttributionModel, keyOf: (t: LeadJourney['touches'][number]) => string | null, spend: Record<string, number>): RoiRow[] {
  const acc = new Map<string, { leads: number; visits: number; bookings: number; revenuePaise: number }>();
  for (const j of journeys) {
    const w = weights(j.touches.length, model);
    j.touches.forEach((t, i) => {
      const k = keyOf(t);
      if (!k || !w[i]) return;
      const a = acc.get(k) ?? { leads: 0, visits: 0, bookings: 0, revenuePaise: 0 };
      a.leads += w[i]!;
      a.visits += w[i]! * j.visits;
      a.bookings += w[i]! * j.bookings;
      a.revenuePaise += w[i]! * j.revenuePaise;
      acc.set(k, a);
    });
  }
  for (const k of Object.keys(spend)) if (!acc.has(k)) acc.set(k, { leads: 0, visits: 0, bookings: 0, revenuePaise: 0 });
  const per = (s: number, n: number) => (s > 0 && n > 0 ? Math.round(s / n) : null);
  return [...acc.entries()]
    .map(([key, a]) => {
      const s = spend[key] ?? 0;
      const r = (n: number) => Math.round(n * 100) / 100;
      return {
        key, leads: r(a.leads), visits: r(a.visits), bookings: r(a.bookings), revenuePaise: Math.round(a.revenuePaise), spendPaise: s,
        costPerLeadPaise: per(s, a.leads), costPerVisitPaise: per(s, a.visits), costPerBookingPaise: per(s, a.bookings),
        roi: s > 0 ? (a.revenuePaise - s) / s : null,
      };
    })
    .sort((x, y) => y.spendPaise - x.spendPaise || y.leads - x.leads);
}
