import { describe, expect, it } from 'vitest';
import { encodeEvent, nextEventId, subscribe } from '@/integrations/realtime/sse';
import { isTopic, MAX_NOTIFY_BYTES, type RealtimeEvent } from '@/integrations/realtime/types';
import { backoffMs } from '@/lib/realtime/client';

describe('realtime topics', () => {
  it('accepts known topic shapes and rejects others', () => {
    expect(isTopic('org:abc')).toBe(true);
    expect(isTopic('org:abc:board:123')).toBe(true);
    expect(isTopic('user:6f1c')).toBe(true);
    expect(isTopic('presence:board:1')).toBe(true);
    expect(isTopic('admin:all')).toBe(false);
    expect(isTopic('user:')).toBe(false);
    expect(isTopic('org:abc def')).toBe(false);
  });
});

describe('encodeEvent', () => {
  it('keeps small payloads intact', () => {
    const json = encodeEvent('user:u1', 'toast', { title: 'Hi' }, 1000);
    const e = JSON.parse(json) as RealtimeEvent<{ title: string }>;
    expect(e).toMatchObject({ topic: 'user:u1', event: 'toast', data: { title: 'Hi' }, ts: 1000 });
    expect(e.truncated).toBeUndefined();
  });

  it('truncates payloads over the NOTIFY limit to the id', () => {
    const big = { id: 'lead-1', notes: 'x'.repeat(MAX_NOTIFY_BYTES) };
    const json = encodeEvent('org:o1', 'lead.updated', big);
    expect(Buffer.byteLength(json)).toBeLessThan(MAX_NOTIFY_BYTES);
    const e = JSON.parse(json) as RealtimeEvent<{ id: string }>;
    expect(e.truncated).toBe(true);
    expect(e.data).toEqual({ id: 'lead-1' });
  });

  it('issues increasing event ids', () => {
    const a = nextEventId(5);
    const b = nextEventId(5);
    expect(a).not.toBe(b);
    expect(Number(b.split('-')[1])).toBeGreaterThan(Number(a.split('-')[1]));
  });
});

describe('client backoff', () => {
  it('grows exponentially and caps at 15 s', () => {
    const mid = () => 0.5;
    expect(backoffMs(0, mid)).toBe(500);
    expect(backoffMs(1, mid)).toBe(1000);
    expect(backoffMs(3, mid)).toBe(4000);
    expect(backoffMs(20, mid)).toBe(15_000);
  });
});

describe('subscribe', () => {
  it('returns an unsubscribe function and tolerates unknown last-event-id', () => {
    const seen: RealtimeEvent[] = [];
    const off = subscribe(['user:nobody'], (e) => seen.push(e), '1-1');
    expect(typeof off).toBe('function');
    off();
    expect(seen).toEqual([]);
  });
});
