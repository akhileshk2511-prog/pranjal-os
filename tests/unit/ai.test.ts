// M15 lane A: pure parts of the AI layer. Mock mode, prompts, schemas, fair-housing on generated copy.
import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));

import { complete, json, llmMode } from '@/integrations/llm';
import { mockTranscribe } from '@/integrations/stt';
import { checkFairHousing } from '@/lib/fair-housing';
import { buildListingPrompt, copyIssues, LISTING_LANGS, listingCopySchema, mockListingCopy, type ListingFacts } from '@/modules/ai/listing-writer/logic';
import { buildReplyPrompt, mockReply } from '@/modules/ai/replies/logic';
import { buildSummaryPrompt, mockSummary, summarySchema, type LeadFacts } from '@/modules/ai/summary/logic';
import { callAnalysisSchema, mockCallAnalysis, QA_MAX, qaTotal, requirementPatch, talkListen } from '@/modules/ai/transcripts/logic';
import { z } from 'zod';

const now = new Date('2026-12-12T10:00:00+05:30');
const base: LeadFacts = {
  code: 'L-10001', firstName: 'Riya', intent: 'rent', bhkMin: 2, bhkMax: 2, budgetMaxPaise: null, rentMaxPaise: 6_500_000,
  areas: ['Lokhandwala'], stage: 'New', stageCategory: 'open', temperature: 'warm', source: 'Website', createdAt: new Date('2026-12-12T08:00:00+05:30'),
  lastActivityAt: null, recent: [], callsConnected: 0, visitsDone: 0, upcomingVisitAt: null, openTasks: 0, goodMatches: 0, dnd: false,
};

describe('LLM adapter', () => {
  it('stays offline under tests even with LIVE_MODE and a key', async () => {
    vi.stubEnv('LIVE_MODE', 'true');
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-test-not-real');
    expect(llmMode()).toBe('mock');
    const t = await complete({ task: 't', promptVersion: 'v1', prompt: 'hello' });
    expect(t.provider).toBe('mock');
    expect(t.tokensIn).toBeGreaterThan(0);
    vi.unstubAllEnvs();
  });
  it('json() validates the mock against the schema', async () => {
    const r = await json({ task: 't', promptVersion: 'v9', prompt: 'x' }, { schema: z.object({ a: z.number() }), mock: () => ({ a: 1 }) });
    expect(r.data).toEqual({ a: 1 });
    expect(r.promptVersion).toBe('v9');
    await expect(json({ task: 't', promptVersion: 'v1', prompt: 'x' }, { schema: z.object({ a: z.number() }), mock: () => ({ a: 'no' }) as never })).rejects.toThrow();
  });
});

describe('lead summary', () => {
  it('a new untouched lead gets "call now", or WhatsApp when on DND', () => {
    expect(mockSummary(base, now).nextAction.kind).toBe('call');
    const dnd = mockSummary({ ...base, dnd: true }, now);
    expect(dnd.nextAction.kind).toBe('whatsapp');
    expect(summarySchema.safeParse(dnd).success).toBe(true);
  });
  it('an upcoming visit means confirm it; strong matches without a visit means share', () => {
    const recent = [{ type: 'call', title: 'Call connected', at: now }];
    expect(mockSummary({ ...base, callsConnected: 1, recent, upcomingVisitAt: new Date(now.getTime() + 48 * 3600_000) }, now).nextAction.kind).toBe('confirm_visit');
    expect(mockSummary({ ...base, callsConnected: 1, recent, goodMatches: 4 }, now).nextAction.kind).toBe('share_listings');
  });
  it('the prompt carries facts but no phone numbers or emails', () => {
    const p = buildSummaryPrompt(base, now);
    expect(p).toContain('L-10001');
    expect(p).toContain('Lokhandwala');
    expect(p).not.toMatch(/\+91|@/);
  });
  it('summary copy has no em dashes', () => {
    expect(mockSummary(base, now).summary).not.toMatch(/[–—]/);
  });
});

describe('reply drafts', () => {
  it('answers the last client message and signs off', () => {
    const ctx = { channel: 'whatsapp', contactFirstName: 'Riya', agentFirstName: 'Asha', requirement: null, thread: [{ from: 'client' as const, text: 'Can I see it this Saturday?' }] };
    const d = mockReply(ctx);
    expect(d.text).toMatch(/^Hi Riya, /);
    expect(d.text).toMatch(/Saturday/);
    expect(d.text.endsWith('Asha')).toBe(true);
    expect(buildReplyPrompt(ctx)).toContain('Client: Can I see it this Saturday?');
  });
});

describe('call analysis', () => {
  const stt = mockTranscribe({ callId: 'c-1', durationSeconds: 120, hints: { agentFirstName: 'Asha', clientFirstName: 'Riya', intent: 'rent', bhk: 2, rentThousand: 65, area: 'Lokhandwala' } });
  it('mock STT is deterministic and has both speakers', () => {
    expect(mockTranscribe({ callId: 'c-1', durationSeconds: 120, hints: { intent: 'rent', bhk: 2, rentThousand: 65, area: 'Lokhandwala' } }).segments.length).toBe(8);
    expect(new Set(stt.segments.map((s) => s.speaker))).toEqual(new Set(['agent', 'client']));
    expect(talkListen(stt.segments)).toBeGreaterThan(0);
  });
  it('extracts only what was said and scores QA within the maximum', () => {
    const a = mockCallAnalysis(stt.text);
    expect(callAnalysisSchema.safeParse(a).success).toBe(true);
    expect(a.extracted).toMatchObject({ intent: 'rent', bhk: 2, rentThousand: 65, budgetLakh: null });
    expect(a.extracted.areas).toContain('Lokhandwala');
    const qa = qaTotal(a.qa);
    expect(qa.total).toBeGreaterThan(0);
    expect(qa.total).toBeLessThanOrEqual(QA_MAX);
    expect(requirementPatch(a.extracted)).toEqual({ bhkMin: 2, bhkMax: 2, rentMaxPaise: 6_500_000 });
  });
  it('a budget in crore becomes lakh and then paise', () => {
    const a = mockCallAnalysis('Client: Around 1.8 crore. 3 BHK in Juhu is what I want.');
    expect(a.extracted.budgetLakh).toBe(180);
    expect(requirementPatch(a.extracted).budgetMaxPaise).toBe(1_800_000_000);
  });
});

describe('listing writer', () => {
  const facts: ListingFacts = {
    listingType: 'rent', propertyType: 'apartment', bhk: 2, carpetSqft: 720, furnishing: 'semi_furnished', floorNumber: 9, parkingCount: 1,
    pricePaise: null, rentPaiseMonthly: 6_500_000, depositPaise: 39_000_000, area: 'Lokhandwala', building: 'Sample Heights', availableFrom: '2027-01-01', petPolicy: 'allowed',
  };
  it.each(LISTING_LANGS)('mock copy in %s is valid and passes fair-housing', (lang) => {
    const c = mockListingCopy(facts, lang);
    expect(listingCopySchema.safeParse(c).success).toBe(true);
    expect(copyIssues(c)).toEqual([]);
    expect(`${c.title} ${c.description}`).not.toMatch(/[–—]/);
  });
  it('flags discriminatory model output', () => {
    const bad = { title: '2 BHK for rent', description: 'Spacious flat near the station, vegetarians only please.', highlights: ['Near station'] };
    expect(copyIssues(bad).length).toBeGreaterThan(0);
    expect(checkFairHousing(mockListingCopy(facts, 'en').description)).toEqual([]);
  });
  it('the stricter retry prompt says not to describe who may live there', () => {
    expect(buildListingPrompt(facts, 'hi', true)).toMatch(/Do not mention who may live there/);
    expect(buildListingPrompt(facts, 'mr')).toMatch(/Marathi/);
  });
});
