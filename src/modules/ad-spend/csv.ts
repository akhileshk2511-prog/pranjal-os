// Parse an ad spend CSV exported from Meta, Google or a portal invoice sheet.
// Columns (any order, header names are case-insensitive): date, platform, campaign, spend, impressions, clicks, leads.
// Dates as YYYY-MM-DD or DD/MM/YYYY. Spend in rupees, Indian grouping allowed (1,25,000.50).
import { SPEND_PLATFORMS, type SpendPlatform } from '@/modules/attribution/models';

export interface SpendRow {
  line: number;
  date: string;
  platform: SpendPlatform;
  campaign: string;
  spendPaise: number;
  impressions: number | null;
  clicks: number | null;
  leads: number | null;
}

export interface ParseResult {
  rows: SpendRow[];
  errors: { line: number; message: string }[];
}

function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (ch === ',' && !q) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseDate(v: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const ind = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v);
  const [y, m, d] = iso ? [+iso[1]!, +iso[2]!, +iso[3]!] : ind ? [+ind[3]!, +ind[2]!, +ind[1]!] : [0, 0, 0];
  if (!y) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parsePlatform(v: string): SpendPlatform | null {
  const s = v.trim().toLowerCase();
  if (/facebook|instagram|meta/.test(s)) return 'meta';
  if (/google|adwords|youtube/.test(s)) return 'google';
  if (/99/.test(s)) return '99acres';
  if (/magic/.test(s)) return 'magicbricks';
  if (/housing/.test(s)) return 'housing';
  if (/nobroker/.test(s)) return 'nobroker';
  if (/print|newspaper/.test(s)) return 'print';
  if (/hoarding|outdoor/.test(s)) return 'hoarding';
  return (SPEND_PLATFORMS as readonly string[]).includes(s) ? (s as SpendPlatform) : null;
}

const int = (v: string | undefined): number | null => {
  if (!v) return null;
  const n = Number(v.replace(/[,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

export function parseSpendCsv(text: string, maxRows = 5000): ParseResult {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const header = splitLine(lines[0] ?? '').map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const ix = { date: col('date', 'day'), platform: col('platform', 'channel', 'source'), campaign: col('campaign', 'campaignname', 'campaigncode'), spend: col('spend', 'amount', 'amountspent', 'cost', 'spendinr'), impressions: col('impressions'), clicks: col('clicks'), leads: col('leads', 'results') };
  const res: ParseResult = { rows: [], errors: [] };
  for (const need of ['date', 'platform', 'spend'] as const) if (ix[need] < 0) res.errors.push({ line: 1, message: `Missing a ${need} column` });
  if (res.errors.length) return res;
  for (let n = 1; n < lines.length; n++) {
    const raw = lines[n]!;
    if (!raw.trim()) continue;
    if (res.rows.length >= maxRows) {
      res.errors.push({ line: n + 1, message: `Only ${maxRows.toLocaleString('en-IN')} rows per file` });
      break;
    }
    const c = splitLine(raw);
    const date = parseDate(c[ix.date] ?? '');
    const platform = parsePlatform(c[ix.platform] ?? '');
    const spendRupees = Number((c[ix.spend] ?? '').replace(/[₹,\s]|rs\.?/gi, ''));
    if (!date) res.errors.push({ line: n + 1, message: 'Date not understood' });
    else if (!platform) res.errors.push({ line: n + 1, message: `Unknown platform "${c[ix.platform] ?? ''}"` });
    else if (!Number.isFinite(spendRupees) || spendRupees < 0) res.errors.push({ line: n + 1, message: 'Spend must be a rupee amount' });
    else
      res.rows.push({
        line: n + 1, date, platform, campaign: ix.campaign >= 0 ? (c[ix.campaign] ?? '') : '', spendPaise: Math.round(spendRupees * 100),
        impressions: int(c[ix.impressions]), clicks: int(c[ix.clicks]), leads: int(c[ix.leads]),
      });
  }
  return res;
}
