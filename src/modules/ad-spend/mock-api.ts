// Mock daily spend from the Meta and Google reporting APIs. Deterministic per campaign and day so imports
// are repeatable; the real pulls arrive with live ad account keys (LIVE_MODE=true).
import { isLive } from '@/integrations/ads/live';

export interface ApiSpendDay {
  date: string;
  spendPaise: number;
  impressions: number;
  clicks: number;
  leads: number;
}

function seeded(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

export function mockDailySpend(platform: 'meta' | 'google', campaignCode: string, dates: string[]): ApiSpendDay[] {
  return dates.map((date) => {
    const r = seeded(`${platform}:${campaignCode}:${date}`);
    const rupees = Math.round((platform === 'meta' ? 1800 : 2600) * (0.6 + r * 0.8));
    const impressions = Math.round(rupees * (platform === 'meta' ? 9 : 3.5));
    const clicks = Math.round(impressions * (platform === 'meta' ? 0.012 : 0.045));
    return { date, spendPaise: rupees * 100, impressions, clicks, leads: Math.max(0, Math.round(clicks * 0.08 - r)) };
  });
}

export const spendApiLive = (platform: 'meta' | 'google') =>
  platform === 'meta' ? isLive('META_AD_ACCOUNT_ID', 'META_ADS_TOKEN') : isLive('GOOGLE_ADS_DEVELOPER_TOKEN', 'GOOGLE_ADS_CUSTOMER_ID', 'GOOGLE_ADS_ACCESS_TOKEN');
