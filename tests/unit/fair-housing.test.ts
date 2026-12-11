import { describe, expect, it } from 'vitest';
import { checkFairHousing, fairHousingError } from '@/lib/fair-housing';

const cats = (t: string) => checkFairHousing(t).map((i) => i.category);

describe('fair-housing guard', () => {
  it.each([
    ['Jain families only', 'religion'],
    ['Only Hindus preferred', 'religion'],
    ['Muslims not allowed', 'religion'],
    ['Gujarati family preferred', 'community'],
    ['Marwaris only please', 'community'],
    ['Brahmin household', 'caste'],
    ['Veg only', 'diet'],
    ['Strictly vegetarian tenants', 'diet'],
    ['Pure veg society', 'diet'],
    ['No non-veg allowed', 'diet'],
    ['Bachelors not allowed', 'marital'],
    ['Married couples only', 'marital'],
    ['Ladies only', 'gender'],
    ['Foreigners not allowed', 'nationality'],
    ['Sirf veg chahiye', 'diet'],
    ['Non veg nahi', 'diet'],
  ])('blocks %s', (text, category) => {
    expect(cats(text)).toContain(category);
  });

  it.each([
    'Spacious 2 BHK flat for rent in Lokhandwala, Andheri West',
    'Near Jain temple and Infiniti Mall, 5 minutes to the metro',
    'Walking distance to St. Louis Christian school and Holy Spirit hospital',
    'Pure veg restaurants nearby, no parking issues',
    'Families and working professionals welcome',
    'No brokerage for owners. Lift, power backup, 24 hour security',
    'Vegetable market downstairs',
    'Semi-furnished apartment with modular kitchen',
    'Pets allowed',
    '',
  ])('allows %s', (text) => {
    expect(checkFairHousing(text)).toEqual([]);
  });

  it('reports each category once with the found phrase', () => {
    const issues = checkFairHousing('Jain only, veg only, Jain families only');
    expect(issues.map((i) => i.category).sort()).toEqual(['diet', 'religion']);
    expect(fairHousingError('Veg only')).toMatch(/found "Veg only"/i);
    expect(fairHousingError('Sea facing 3 BHK')).toBeNull();
    expect(checkFairHousing(null)).toEqual([]);
  });

  it('never suggests text with an em dash', () => {
    for (const i of checkFairHousing('Jain only, Bachelors not allowed, Ladies only')) expect(i.message).not.toContain('—');
  });
});
