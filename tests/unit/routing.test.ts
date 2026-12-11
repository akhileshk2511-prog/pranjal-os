// Routing engine (M4 C4): conditions, stickiness, caps, strategies, fallbacks, working hours and holidays.
import { describe, expect, it } from 'vitest';
import { evaluate, conditionMiss, describeRule, type EvaluateInput } from '@/modules/routing/service';
import { addWorkingMinutes, inRuleHours, isOpen, istInstant, nextOpen, type Calendar } from '@/modules/routing/time';
import type { Candidate, LeadFacts, Rule } from '@/modules/routing/types';

const MON = '2026-12-14'; // a Monday
const at = (date: string, hhmm: string) => istInstant(date, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));

const person = (id: string, name: string, extra: Partial<Candidate> = {}): Candidate => ({
  id,
  name,
  roleKey: 'agent',
  isActive: true,
  availability: 'available',
  languages: ['english'],
  territoryIds: [],
  skills: [],
  teamIds: [],
  managerId: null,
  openLeads: 0,
  lastAssignedAt: null,
  ...extra,
});

const asha = person('u-asha', 'Asha Testagent', { territoryIds: ['mm-lok'], teamIds: ['t-west'] });
const bina = person('u-bina', 'Bina Rao', { openLeads: 3, teamIds: ['t-west'] });
const chetan = person('u-chetan', 'Chetan Shah', { openLeads: 1, languages: ['english', 'gujarati'], teamIds: ['t-west'] });

const rule = (r: Partial<Rule> & Pick<Rule, 'id' | 'strategy'>): Rule => ({
  name: r.id,
  priority: 10,
  isActive: true,
  conditions: {},
  targetUserId: null,
  targetTeamId: null,
  targetUserIds: [],
  weights: null,
  respectAvailability: true,
  stickiness: true,
  capPerUser: null,
  fallbackUserId: null,
  slaMinutes: null,
  escalation: [],
  ...r,
});

const facts = (f: Partial<LeadFacts> = {}): LeadFacts => ({
  sourceId: 's-web',
  sourceKey: 'website',
  sourceName: 'Website',
  campaignId: null,
  intent: 'rent',
  microMarketIds: ['mm-lok'],
  projectIds: [],
  budgetPaise: 80_000 * 100,
  language: null,
  isNri: false,
  at: at(MON, '11:00'),
  ...f,
});

const run = (over: Partial<EvaluateInput>) =>
  evaluate({
    rules: [],
    facts: facts(),
    candidates: [asha, bina, chetan],
    previousOwnerId: null,
    states: {},
    orgFallbackUserId: null,
    orgSlaMinutes: 5,
    ...over,
  });

describe('conditions', () => {
  it('matches source, intent, locality and budget, and explains misses', () => {
    const c = { sourceIds: ['s-web'], intents: ['rent'], microMarketIds: ['mm-lok'], budgetMaxPaise: 100_000 * 100 };
    expect(conditionMiss(c, facts())).toBeNull();
    expect(conditionMiss(c, facts({ sourceId: 's-99', sourceName: '99acres' }))).toBe('source is 99acres');
    expect(conditionMiss(c, facts({ intent: 'buy' }))).toBe('requirement is buy');
    expect(conditionMiss(c, facts({ microMarketIds: ['mm-andheri'] }), { microMarkets: { 'mm-andheri': 'Andheri West' } })).toBe('locality is Andheri West');
    expect(conditionMiss(c, facts({ budgetPaise: 200_000 * 100 }))).toMatch(/above the band/);
    expect(conditionMiss({ isNri: true }, facts())).toBe('lead is not NRI');
    expect(conditionMiss({ languages: ['marathi'] }, facts({ language: 'marathi' }))).toBeNull();
  });

  it('rule hours, including an overnight window', () => {
    const day = { days: [1, 2, 3, 4, 5], from: '10:00', to: '19:00' };
    expect(inRuleHours(day, at(MON, '11:00'))).toBe(true);
    expect(inRuleHours(day, at(MON, '20:00'))).toBe(false);
    expect(inRuleHours(day, at('2026-12-13', '11:00'))).toBe(false); // Sunday
    const night = { days: [0, 1, 2, 3, 4, 5, 6], from: '20:00', to: '09:00' };
    expect(inRuleHours(night, at(MON, '23:30'))).toBe(true);
    expect(inRuleHours(night, at(MON, '08:00'))).toBe(true);
    expect(inRuleHours(night, at(MON, '12:00'))).toBe(false);
  });
});

describe('evaluate', () => {
  it('first matching rule by priority wins, with an explanation', () => {
    const d = run({
      rules: [
        rule({ id: 'buyers', priority: 5, strategy: 'specific_user', targetUserId: 'u-bina', conditions: { intents: ['buy'] } }),
        rule({ id: 'lokhandwala', priority: 10, strategy: 'specific_user', targetUserId: 'u-asha', conditions: { microMarketIds: ['mm-lok'] } }),
      ],
    });
    expect(d.userId).toBe('u-asha');
    expect(d.ruleId).toBe('lokhandwala');
    expect(d.reason).toBe('rule');
    expect(d.explanation[0]).toMatch(/Skipped "buyers": requirement is rent/);
    expect(d.explanation.at(-1)).toMatch(/assigned to Asha Testagent/);
  });

  it('is deterministic', () => {
    const input = { rules: [rule({ id: 'rr', strategy: 'round_robin' })] };
    expect(run(input)).toEqual(run(input));
  });

  it('inactive rules are ignored', () => {
    const d = run({ rules: [rule({ id: 'off', isActive: false, strategy: 'specific_user', targetUserId: 'u-bina' })] });
    expect(d.ruleId).toBeNull();
  });

  it('stickiness sends a returning contact to the previous owner', () => {
    const rules = [rule({ id: 'r', strategy: 'specific_user', targetUserId: 'u-asha' })];
    const d = run({ rules, previousOwnerId: 'u-bina' });
    expect(d.userId).toBe('u-bina');
    expect(d.reason).toBe('sticky');
    // Not sticky when the rule turns it off.
    expect(run({ rules: [{ ...rules[0]!, stickiness: false }], previousOwnerId: 'u-bina' }).userId).toBe('u-asha');
    // Previous owner on leave: rules apply.
    const away = run({ rules, previousOwnerId: 'u-bina', candidates: [asha, { ...bina, availability: 'on_leave' }, chetan] });
    expect(away.userId).toBe('u-asha');
  });

  it('caps and availability skip people; rule fallback then next rule', () => {
    const capped = run({ rules: [rule({ id: 'll', strategy: 'least_loaded', targetUserIds: ['u-bina', 'u-chetan'], capPerUser: 1 })] });
    // Chetan has 1 open (at cap), Bina 3: nobody eligible, falls to org fallback logic (least loaded agent overall = Asha).
    expect(capped.userId).toBe('u-asha');
    expect(capped.reason).toBe('fallback');

    const withFb = run({ rules: [rule({ id: 'll', strategy: 'least_loaded', targetUserIds: ['u-bina'], capPerUser: 1, fallbackUserId: 'u-chetan' })] });
    expect(withFb.userId).toBe('u-chetan');

    const away = run({ rules: [rule({ id: 's', strategy: 'specific_user', targetUserId: 'u-asha' })], candidates: [{ ...asha, availability: 'away' }, bina, chetan] });
    expect(away.userId).not.toBe('u-asha');
  });

  it('round robin advances the cursor and skips unavailable people', () => {
    const r = rule({ id: 'rr', strategy: 'round_robin', targetUserIds: ['u-asha', 'u-bina', 'u-chetan'] });
    const got: string[] = [];
    let states: EvaluateInput['states'] = {};
    for (let i = 0; i < 4; i++) {
      const d = run({ rules: [r], states });
      got.push(d.userId!);
      states = { rr: d.nextState! };
    }
    expect(got).toEqual(['u-asha', 'u-bina', 'u-chetan', 'u-asha']);
    const skip = run({ rules: [r], states: { rr: { cursor: 1, lastAssignedUserId: 'u-asha' } }, candidates: [asha, { ...bina, availability: 'away' }, chetan] });
    expect(skip.userId).toBe('u-chetan');
  });

  it('weighted turns follow the weights', () => {
    const r = rule({ id: 'w', strategy: 'weighted', targetUserIds: ['u-asha', 'u-bina'], weights: { 'u-asha': 3, 'u-bina': 1 } });
    const counts: Record<string, number> = {};
    let states: EvaluateInput['states'] = {};
    for (let i = 0; i < 8; i++) {
      const d = run({ rules: [r], states });
      counts[d.userId!] = (counts[d.userId!] ?? 0) + 1;
      states = { w: d.nextState! };
    }
    expect(counts).toEqual({ 'u-asha': 6, 'u-bina': 2 });
  });

  it('least loaded and team queue pick the fewest open leads', () => {
    expect(run({ rules: [rule({ id: 'll', strategy: 'least_loaded', targetUserIds: ['u-bina', 'u-chetan'] })] }).userId).toBe('u-chetan');
    expect(run({ rules: [rule({ id: 'tq', strategy: 'team_queue', targetTeamId: 't-west' })] }).userId).toBe('u-asha');
  });

  it('territory and language filters', () => {
    const terr = run({ rules: [rule({ id: 't', strategy: 'least_loaded', conditions: { candidateFilter: { territory: true } } })] });
    expect(terr.userId).toBe('u-asha');
    const lang = run({ rules: [rule({ id: 'l', strategy: 'least_loaded', conditions: { candidateFilter: { language: true } } })], facts: facts({ language: 'gujarati' }) });
    expect(lang.userId).toBe('u-chetan');
  });

  it('org fallback, then orphan when nobody is available', () => {
    expect(run({ orgFallbackUserId: 'u-bina' }).userId).toBe('u-bina');
    const none = run({ candidates: [{ ...asha, availability: 'away' }] });
    expect(none.userId).toBeNull();
    expect(none.explanation.at(-1)).toMatch(/orphan/);
  });

  it('describes a rule as a sentence', () => {
    const s = describeRule(
      { conditions: { sourceIds: ['s-web'], microMarketIds: ['mm-lok'] }, strategy: 'specific_user', targetUserId: 'u-asha', targetTeamId: null, targetUserIds: [] },
      { sources: { 's-web': 'Website' }, microMarkets: { 'mm-lok': 'Lokhandwala' }, users: { 'u-asha': 'Asha Testagent' }, teams: {} },
    );
    expect(s).toBe('When a lead comes from Website in Lokhandwala, assign to Asha Testagent.');
  });

  it('evaluates 10,000 leads against 50 rules quickly', () => {
    const rules = Array.from({ length: 50 }, (_, i) => rule({ id: `r${i}`, priority: i, strategy: 'round_robin', conditions: { intents: [i === 49 ? 'rent' : 'buy'] } }));
    const t0 = performance.now();
    for (let i = 0; i < 10_000; i++) run({ rules });
    const per = (performance.now() - t0) / 10_000;
    expect(per).toBeLessThan(1);
  });
});

describe('working hours and holidays', () => {
  const cal: Calendar = {
    hours: { mon: ['10:00', '20:00'], tue: { open: '10:00', close: '20:00' }, wed: ['10:00', '20:00'], sun: null },
    holidays: [{ date: '2026-12-15', name: 'Closed' }, { date: '2026-12-16', startsAt: '10:00', endsAt: '14:00' }],
  };

  it('isOpen and nextOpen respect hours, Sundays and holidays', () => {
    expect(isOpen(cal, at(MON, '11:00'))).toBe(true);
    expect(isOpen(cal, at(MON, '21:00'))).toBe(false);
    expect(isOpen(cal, at('2026-12-15', '11:00'))).toBe(false); // full holiday
    expect(isOpen(cal, at('2026-12-16', '11:00'))).toBe(false); // partial closure
    expect(isOpen(cal, at('2026-12-16', '15:00'))).toBe(true);
    // Monday 9 PM: Tuesday is a holiday, Wednesday reopens at 14:00.
    expect(nextOpen(cal, at(MON, '21:00')).toISOString()).toBe(at('2026-12-16', '14:00').toISOString());
  });

  it('addWorkingMinutes pauses the clock outside working time', () => {
    expect(addWorkingMinutes(cal, at(MON, '11:00'), 5).toISOString()).toBe(at(MON, '11:05').toISOString());
    expect(addWorkingMinutes(cal, at(MON, '19:58'), 5).toISOString()).toBe(at('2026-12-16', '14:03').toISOString());
    expect(addWorkingMinutes(cal, at('2026-12-13', '09:00'), 5).toISOString()).toBe(at(MON, '10:05').toISOString());
  });
});
