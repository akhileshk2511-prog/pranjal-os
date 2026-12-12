// Pure inspection logic: room checklists, move-in vs move-out comparison and suggested deposit deductions.
// No database or server imports so the unit tests and client components can use it.

export type Condition = 'good' | 'fair' | 'damaged' | 'missing';
export type InspectionKind = 'move_in' | 'move_out' | 'periodic';

export interface ChecklistItem {
  room: string;
  item: string;
  condition: Condition;
  note?: string;
  mediaIds?: string[];
}

export interface MeterReading {
  meter: string;
  reading: number;
  mediaId?: string;
}

export const CONDITIONS: readonly Condition[] = ['good', 'fair', 'damaged', 'missing'];
export const CONDITION_LABEL: Record<Condition, string> = { good: 'Good', fair: 'Fair', damaged: 'Damaged', missing: 'Missing' };
export const KIND_LABEL: Record<InspectionKind, string> = { move_in: 'Move-in', move_out: 'Move-out', periodic: 'Periodic' };
const RANK: Record<Condition, number> = { good: 0, fair: 1, damaged: 2, missing: 3 };

const COMMON_ROOM = ['Walls and paint', 'Flooring', 'Doors and locks', 'Windows and grills', 'Lights and switches', 'Fans'];
const KITCHEN = ['Platform and sink', 'Taps and plumbing', 'Chimney or exhaust', 'Cabinets', 'Gas pipeline', ...COMMON_ROOM.slice(0, 3)];
const BATHROOM = ['Taps and shower', 'Toilet and flush', 'Geyser', 'Tiles', 'Exhaust fan', 'Doors and locks'];

export const DEFAULT_METERS = ['Electricity', 'Water', 'Piped gas'];

/** Room list for a flat by BHK (1 RK = 0). Commercial units get a simpler list. */
export function defaultRooms(bhk: number | null, commercial = false): string[] {
  if (commercial) return ['Reception', 'Work area', 'Cabins', 'Pantry', 'Washroom'];
  const beds = Math.max(0, Math.floor(bhk ?? 1));
  const rooms = ['Living room', 'Kitchen'];
  for (let i = 1; i <= beds; i++) rooms.push(beds === 1 ? 'Bedroom' : `Bedroom ${i}`);
  const baths = Math.max(1, Math.min(beds, 3));
  for (let i = 1; i <= baths; i++) rooms.push(baths === 1 ? 'Bathroom' : `Bathroom ${i}`);
  rooms.push('Balcony', 'Entrance and keys');
  return rooms;
}

function itemsFor(room: string): string[] {
  if (room === 'Kitchen' || room === 'Pantry') return KITCHEN;
  if (room.startsWith('Bathroom') || room === 'Washroom') return BATHROOM;
  if (room === 'Entrance and keys') return ['Main door and lock', 'Safety door', 'Doorbell', 'Keys handed over'];
  if (room === 'Balcony') return ['Railing', 'Flooring', 'Drain', 'Lights and switches'];
  return COMMON_ROOM;
}

/** A blank checklist: every item starts as good, so the inspector only marks what is not. */
export function buildChecklist(rooms: string[], furnishing: { item: string; qty: number }[] = []): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  for (const room of rooms) for (const item of itemsFor(room)) out.push({ room, item, condition: 'good' });
  for (const f of furnishing) out.push({ room: 'Furniture and appliances', item: f.qty > 1 ? `${f.item} (${f.qty})` : f.item, condition: 'good' });
  return out;
}

/** Move-out starts from the move-in list (same rooms and items), conditions reset to good, notes and photos cleared. */
export function checklistFromBaseline(baseline: ChecklistItem[]): ChecklistItem[] {
  return baseline.map((b) => ({ room: b.room, item: b.item, condition: 'good' }));
}

export const itemKey = (i: Pick<ChecklistItem, 'room' | 'item'>) => `${i.room}::${i.item}`;

/**
 * Suggested deduction per item when it got worse between move-in and move-out, in paise.
 * Wear from good to fair is normal ageing in Mumbai rentals and costs nothing by default.
 * These are starting points the agent edits; nothing is deducted until the deposit lane records it.
 */
export const DEFAULT_RATES_PAISE: Record<'fair' | 'damaged' | 'missing', number> = {
  fair: 0,
  damaged: 2_500_00,
  missing: 1_500_00,
};

export interface ItemDifference {
  room: string;
  item: string;
  before: Condition | null; // null when the item was not on the move-in list
  after: Condition;
  note?: string;
  mediaIds: string[];
  suggestedPaise: number;
}

export interface MeterDifference {
  meter: string;
  before: number | null;
  after: number;
  used: number | null;
}

export interface Comparison {
  differences: ItemDifference[];
  meters: MeterDifference[];
  suggestedTotalPaise: number;
  /** Items checked at move-out. */
  checked: number;
  /** Items that stayed the same or improved. */
  unchanged: number;
}

export function compareInspections(
  moveIn: { checklist: ChecklistItem[]; meterReadings: MeterReading[] } | null,
  moveOut: { checklist: ChecklistItem[]; meterReadings: MeterReading[] },
  rates: Partial<typeof DEFAULT_RATES_PAISE> = {},
): Comparison {
  const r = { ...DEFAULT_RATES_PAISE, ...rates };
  const before = new Map((moveIn?.checklist ?? []).map((i) => [itemKey(i), i.condition] as const));
  const differences: ItemDifference[] = [];
  let unchanged = 0;
  for (const it of moveOut.checklist) {
    const b = before.get(itemKey(it)) ?? null;
    const worse = b === null ? it.condition !== 'good' : RANK[it.condition] > RANK[b];
    if (!worse) {
      unchanged++;
      continue;
    }
    const suggestedPaise = it.condition === 'good' ? 0 : r[it.condition];
    differences.push({ room: it.room, item: it.item, before: b, after: it.condition, note: it.note, mediaIds: it.mediaIds ?? [], suggestedPaise });
  }
  const prevMeters = new Map((moveIn?.meterReadings ?? []).map((m) => [m.meter, m.reading] as const));
  const meters = moveOut.meterReadings.map((m) => {
    const b = prevMeters.get(m.meter) ?? null;
    return { meter: m.meter, before: b, after: m.reading, used: b === null ? null : Math.max(0, m.reading - b) };
  });
  return {
    differences,
    meters,
    suggestedTotalPaise: differences.reduce((s, d) => s + d.suggestedPaise, 0),
    checked: moveOut.checklist.length,
    unchanged,
  };
}

/** Never suggest deducting more than the deposit held. */
export function capToDeposit(totalPaise: number, depositHeldPaise: number | null): number {
  if (depositHeldPaise === null) return totalPaise;
  return Math.max(0, Math.min(totalPaise, depositHeldPaise));
}

export interface ChecklistProgress {
  total: number;
  flagged: number;
  withPhotos: number;
  /** Damaged or missing items without a photo: a move-out should not be completed with these. */
  needPhoto: number;
}

export function checklistProgress(items: ChecklistItem[]): ChecklistProgress {
  let flagged = 0;
  let withPhotos = 0;
  let needPhoto = 0;
  for (const i of items) {
    const photos = (i.mediaIds?.length ?? 0) > 0;
    if (photos) withPhotos++;
    if (i.condition !== 'good') flagged++;
    if ((i.condition === 'damaged' || i.condition === 'missing') && !photos) needPhoto++;
  }
  return { total: items.length, flagged, withPhotos, needPhoto };
}

export type InspectionStatus = 'scheduled' | 'in_progress' | 'completed' | 'signed';

export function inspectionStatus(i: { completedAt: string | Date | null; signedByTenantAt: string | Date | null; signedByLandlordAt: string | Date | null; touched: boolean }): InspectionStatus {
  if (i.completedAt && i.signedByTenantAt && i.signedByLandlordAt) return 'signed';
  if (i.completedAt) return 'completed';
  return i.touched ? 'in_progress' : 'scheduled';
}

export const STATUS_LABEL: Record<InspectionStatus, string> = {
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  signed: 'Signed by both',
};
