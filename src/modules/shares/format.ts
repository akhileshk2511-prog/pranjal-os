// Message composition for listing shares (pure, unit tested).
import { formatBhk, formatINRCompact } from '@/lib/format';

export interface ShareLine {
  title: string;
  bhk: number | null;
  locality: string | null;
  pricePaise: number | null;
  rentPaise: number | null;
  url: string;
}

export function priceLabel(l: { pricePaise: number | null; rentPaise: number | null }): string | null {
  if (l.rentPaise != null) return `${formatINRCompact(l.rentPaise)}/month`;
  if (l.pricePaise != null) return formatINRCompact(l.pricePaise);
  return null;
}

export function shareSummary(l: Omit<ShareLine, 'url'>): string {
  const head = l.bhk != null ? `${formatBhk(l.bhk)}${l.locality ? ` in ${l.locality}` : ''}` : l.title;
  return [head, priceLabel(l)].filter(Boolean).join(', ');
}

/** "1. 2 BHK in Lokhandwala, ₹1.25 Cr\nhttps://…" blocks, numbered when more than one. */
export function linksBlock(lines: ShareLine[]): string {
  return lines.map((l, i) => `${lines.length > 1 ? `${i + 1}. ` : ''}${shareSummary(l)}\n${l.url}`).join('\n\n');
}

/** Single-line form for template parameters (WhatsApp rejects newlines inside a parameter; SMS keeps it short). */
export function linksInline(lines: ShareLine[]): string {
  return lines.map((l, i) => `${lines.length > 1 ? `${i + 1}) ` : ''}${shareSummary(l)}: ${l.url}`).join('; ');
}

export function composeShareText(opts: { firstName: string | null; agentName: string; orgName: string; lines: ShareLine[]; note?: string }): string {
  const greet = `Hi ${opts.firstName ?? 'there'},`;
  const intro = opts.note?.trim()
    ? opts.note.trim()
    : opts.lines.length === 1
      ? 'Here is a home that fits what you are looking for:'
      : `Here are ${opts.lines.length} homes that fit what you are looking for:`;
  return `${greet} ${intro}\n\n${linksBlock(opts.lines)}\n\n${opts.agentName}, ${opts.orgName}`;
}

/** 10 character base62 token: unguessable enough for a share link, short enough for SMS. */
export function newShareCode(bytes: Uint8Array): string {
  const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  let s = '';
  for (let i = 0; i < 10; i++) s += A[bytes[i]! % 62];
  return s;
}

export function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}
