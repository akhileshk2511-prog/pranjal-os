import { describe, expect, it } from 'vitest';
import {
  buildChecklist, capToDeposit, checklistFromBaseline, checklistProgress, compareInspections, defaultRooms, inspectionStatus,
  type ChecklistItem,
} from '@/modules/inspections/service';

describe('inspection checklists', () => {
  it('builds rooms by BHK', () => {
    expect(defaultRooms(2)).toEqual(['Living room', 'Kitchen', 'Bedroom 1', 'Bedroom 2', 'Bathroom 1', 'Bathroom 2', 'Balcony', 'Entrance and keys']);
    expect(defaultRooms(1)).toContain('Bedroom');
    expect(defaultRooms(0)).not.toContain('Bedroom');
    expect(defaultRooms(null, true)).toContain('Work area');
  });

  it('starts every item as good and adds furniture', () => {
    const list = buildChecklist(defaultRooms(1), [{ item: 'Sofa', qty: 1 }, { item: 'Dining chair', qty: 4 }]);
    expect(list.every((i) => i.condition === 'good')).toBe(true);
    expect(list.filter((i) => i.room === 'Furniture and appliances').map((i) => i.item)).toEqual(['Sofa', 'Dining chair (4)']);
    expect(new Set(list.map((i) => `${i.room}::${i.item}`)).size).toBe(list.length);
  });

  it('move-out copies the move-in items with fresh conditions and no photos', () => {
    const base: ChecklistItem[] = [{ room: 'Kitchen', item: 'Sink', condition: 'fair', note: 'scratch', mediaIds: ['a'] }];
    expect(checklistFromBaseline(base)).toEqual([{ room: 'Kitchen', item: 'Sink', condition: 'good' }]);
  });
});

describe('move-in against move-out', () => {
  const moveIn = {
    checklist: [
      { room: 'Kitchen', item: 'Sink', condition: 'good' },
      { room: 'Kitchen', item: 'Chimney', condition: 'fair' },
      { room: 'Bedroom', item: 'Fan', condition: 'good' },
      { room: 'Bedroom', item: 'Walls', condition: 'damaged' },
    ] as ChecklistItem[],
    meterReadings: [{ meter: 'Electricity', reading: 1200 }],
  };

  it('flags only items that got worse and suggests deductions', () => {
    const cmp = compareInspections(moveIn, {
      checklist: [
        { room: 'Kitchen', item: 'Sink', condition: 'damaged', note: 'cracked', mediaIds: ['p1'] },
        { room: 'Kitchen', item: 'Chimney', condition: 'fair' }, // same as move-in
        { room: 'Bedroom', item: 'Fan', condition: 'missing' },
        { room: 'Bedroom', item: 'Walls', condition: 'fair' }, // better than move-in
        { room: 'Balcony', item: 'Railing', condition: 'fair' }, // not on move-in list: fair costs nothing by default
      ],
      meterReadings: [{ meter: 'Electricity', reading: 1900 }, { meter: 'Water', reading: 50 }],
    });
    expect(cmp.differences.map((d) => `${d.item}:${d.before}>${d.after}:${d.suggestedPaise}`)).toEqual([
      'Sink:good>damaged:250000',
      'Fan:good>missing:150000',
      'Railing:null>fair:0',
    ]);
    expect(cmp.suggestedTotalPaise).toBe(4_000_00);
    expect(cmp.unchanged).toBe(2);
    expect(cmp.meters).toEqual([
      { meter: 'Electricity', before: 1200, after: 1900, used: 700 },
      { meter: 'Water', before: null, after: 50, used: null },
    ]);
  });

  it('accepts custom rates and caps at the deposit', () => {
    const cmp = compareInspections(null, { checklist: [{ room: 'R', item: 'I', condition: 'damaged' }], meterReadings: [] }, { damaged: 10_000_00 });
    expect(cmp.suggestedTotalPaise).toBe(10_000_00);
    expect(capToDeposit(10_000_00, 6_000_00)).toBe(6_000_00);
    expect(capToDeposit(10_000_00, null)).toBe(10_000_00);
    expect(capToDeposit(-5, 100)).toBe(0);
  });

  it('progress counts damaged items without photos', () => {
    const p = checklistProgress([
      { room: 'A', item: '1', condition: 'damaged' },
      { room: 'A', item: '2', condition: 'missing', mediaIds: ['x'] },
      { room: 'A', item: '3', condition: 'fair' },
      { room: 'A', item: '4', condition: 'good' },
    ]);
    expect(p).toEqual({ total: 4, flagged: 3, withPhotos: 1, needPhoto: 1 });
  });

  it('status from dates', () => {
    expect(inspectionStatus({ completedAt: null, signedByTenantAt: null, signedByLandlordAt: null, touched: false })).toBe('scheduled');
    expect(inspectionStatus({ completedAt: null, signedByTenantAt: null, signedByLandlordAt: null, touched: true })).toBe('in_progress');
    expect(inspectionStatus({ completedAt: '2026-01-01', signedByTenantAt: '2026-01-01', signedByLandlordAt: null, touched: true })).toBe('completed');
    expect(inspectionStatus({ completedAt: '2026-01-01', signedByTenantAt: '2026-01-01', signedByLandlordAt: '2026-01-01', touched: true })).toBe('signed');
  });
});
