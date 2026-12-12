import { describe, expect, it } from 'vitest';
import { cleanDefinition, definitionSchema, describeDefinition } from '@/modules/segments/definition';

describe('segment definitions', () => {
  it('parses every rule kind and rejects unknown fields', () => {
    const ok = definitionSchema.safeParse({
      match: 'any',
      rules: [
        { field: 'intent', values: ['buy'] },
        { field: 'area', ids: ['0190a0b0-0000-7000-8000-000000000001'] },
        { field: 'budget_at_most', value: 25_000_000 },
        { field: 'nri', value: true },
      ],
    });
    expect(ok.success).toBe(true);
    expect(definitionSchema.safeParse({ rules: [{ field: 'salary', value: 5 }] }).success).toBe(false);
    expect(definitionSchema.safeParse({ rules: [{ field: 'area', ids: ['not-a-uuid'] }] }).success).toBe(false);
  });

  it('defaults to "all" with no rules', () => {
    expect(definitionSchema.parse({})).toEqual({ match: 'all', rules: [] });
  });

  it('drops enum values that are not real options and rules left empty', () => {
    const d = cleanDefinition({ match: 'all', rules: [{ field: 'intent', values: ['buy', 'teleport'] }, { field: 'status', values: ['nope'] }] });
    expect(d.rules).toEqual([{ field: 'intent', values: ['buy'] }]);
  });

  it('describes rules in one readable line with Indian money', () => {
    const line = describeDefinition(
      { match: 'all', rules: [{ field: 'intent', values: ['buy'] }, { field: 'budget_at_most', value: 25_000_000 }, { field: 'area', ids: ['x'] }, { field: 'nri', value: true }] },
      { x: 'Lokhandwala' },
    );
    expect(line).toBe('Intent is Buy, Budget up to (₹) ₹2.5 Cr, Area is Lokhandwala, NRI: yes');
    expect(describeDefinition({ match: 'any', rules: [] })).toBe('Every lead');
    expect(line).not.toMatch(/[–—]/);
  });
});
