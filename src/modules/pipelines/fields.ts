// Fields a stage can require before a lead may enter it. Pure, shared by client and server.
// Keys are stored in stages.required_fields.

export interface LeadFieldSnapshot {
  intent: string;
  segment?: string | null;
  propertyTypes?: string[] | null;
  bhkMin?: number | null;
  bhkMax?: number | null;
  budgetMaxPaise?: number | null;
  rentMaxPaise?: number | null;
  microMarketIds?: string[] | null;
  nextFollowUpAt?: Date | string | null;
  moveInBy?: string | null;
  possession?: string | null;
  financing?: string | null;
  ownerUserId?: string | null;
  customFields?: Record<string, unknown> | null;
}

export type RequiredFieldKey =
  | 'budget'
  | 'localities'
  | 'bhk'
  | 'next_follow_up'
  | 'move_in_or_possession'
  | 'financing'
  | 'owner'
  | 'token_amount'
  | 'deal_value';

/** How the prompt dialog asks for a missing field. */
export type FieldInput = 'money' | 'micro_markets' | 'bhk' | 'datetime' | 'date' | 'financing' | 'user';

export interface RequiredFieldDef {
  key: RequiredFieldKey;
  label: string;
  input: FieldInput;
  isSet: (l: LeadFieldSnapshot) => boolean;
}

const rental = (l: LeadFieldSnapshot) => l.intent === 'rent' || l.intent === 'lease';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export const REQUIRED_FIELDS: Record<RequiredFieldKey, RequiredFieldDef> = {
  budget: {
    key: 'budget',
    label: 'Budget or rent',
    input: 'money',
    isSet: (l) => (rental(l) ? num(l.rentMaxPaise) : num(l.budgetMaxPaise)) || num(l.budgetMaxPaise) || num(l.rentMaxPaise),
  },
  localities: { key: 'localities', label: 'Preferred localities', input: 'micro_markets', isSet: (l) => (l.microMarketIds?.length ?? 0) > 0 },
  bhk: {
    key: 'bhk',
    label: 'BHK',
    input: 'bhk',
    isSet: (l) => num(l.bhkMin) || num(l.bhkMax) || l.segment === 'commercial',
  },
  next_follow_up: { key: 'next_follow_up', label: 'Next follow-up', input: 'datetime', isSet: (l) => !!l.nextFollowUpAt },
  move_in_or_possession: {
    key: 'move_in_or_possession',
    label: 'Move-in date or possession',
    input: 'date',
    isSet: (l) => !!l.moveInBy || !!l.possession,
  },
  financing: { key: 'financing', label: 'Financing (loan or own funds)', input: 'financing', isSet: (l) => !!l.financing },
  owner: { key: 'owner', label: 'Owner (agent)', input: 'user', isSet: (l) => !!l.ownerUserId },
  token_amount: {
    key: 'token_amount',
    label: 'Token amount',
    input: 'money',
    isSet: (l) => num(l.customFields?.tokenAmountPaise),
  },
  deal_value: {
    key: 'deal_value',
    label: 'Deal value',
    input: 'money',
    isSet: (l) => num(l.customFields?.dealValuePaise),
  },
};

export const REQUIRED_FIELD_KEYS = Object.keys(REQUIRED_FIELDS) as RequiredFieldKey[];

export function isRequiredFieldKey(k: string): k is RequiredFieldKey {
  return k in REQUIRED_FIELDS;
}

/** Which of the stage's required fields are missing on this lead. Unknown keys are ignored. */
export function missingFields(required: readonly string[], lead: LeadFieldSnapshot): RequiredFieldDef[] {
  return required.filter(isRequiredFieldKey).map((k) => REQUIRED_FIELDS[k]).filter((f) => !f.isSet(lead));
}
