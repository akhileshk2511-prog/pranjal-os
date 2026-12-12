// Unit pricing from a project pricing scheme (F10.4). Pure, no I/O. Money in paise.
// RERA requires sale by carpet area, so the per sq ft rates apply to carpet area.
// Floor rise: each rule { fromFloor, paisePerSqftPerFloor } adds its rate for every floor from fromFloor up to
// the unit's floor. A floor row with its own floor-rise rate overrides the rules.

export interface FloorRiseRule {
  fromFloor: number;
  paisePerSqftPerFloor: number;
}
export interface PlcRule {
  key: string;
  label: string;
  paisePerSqft?: number;
  fixedPaise?: number;
}
export interface OtherCharge {
  key: string;
  label: string;
  fixedPaise?: number;
  /** Percent of agreement value. */
  percent?: number;
  gstPercent?: number;
  bankAccountId?: string;
}
export interface SchemeInput {
  baseRatePaisePerSqft: number;
  floorRiseRules: FloorRiseRule[];
  plcRules: PlcRule[];
  parkingPaise: number | null;
  otherCharges: OtherCharge[];
}
export interface UnitInput {
  carpetSqft: number;
  floorNumber: number;
  plcKeys: string[];
  /** Floor-level override from the floors table, per sq ft. */
  floorRiseOverridePaisePerSqft?: number | null;
  parkingCount?: number;
}

export interface UnitPrice {
  basePaise: number;
  floorRisePaisePerSqft: number;
  floorRisePaise: number;
  plc: { key: string; label: string; amountPaise: number }[];
  parkingPaise: number;
  /** Base + floor rise + PLC + parking. */
  agreementValuePaise: number;
  effectiveRatePaisePerSqft: number;
}

/** Round to the nearest whole rupee (100 paise). */
export const roundRupee = (paise: number): number => Math.round(paise / 100) * 100;

export function floorRiseRate(rules: FloorRiseRule[], floor: number): number {
  let total = 0;
  for (const r of rules) {
    if (floor >= r.fromFloor && r.paisePerSqftPerFloor > 0) total += (floor - r.fromFloor + 1) * r.paisePerSqftPerFloor;
  }
  return total;
}

export function priceUnit(scheme: SchemeInput, unit: UnitInput): UnitPrice {
  const area = Math.max(0, unit.carpetSqft);
  const basePaise = roundRupee(area * scheme.baseRatePaisePerSqft);
  const frRate = unit.floorRiseOverridePaisePerSqft ?? floorRiseRate(scheme.floorRiseRules, unit.floorNumber);
  const floorRisePaise = roundRupee(area * frRate);
  const plc = scheme.plcRules
    .filter((r) => unit.plcKeys.includes(r.key))
    .map((r) => ({ key: r.key, label: r.label, amountPaise: roundRupee((r.fixedPaise ?? 0) + area * (r.paisePerSqft ?? 0)) }));
  const parkingPaise = (scheme.parkingPaise ?? 0) * (unit.parkingCount ?? 1);
  const agreementValuePaise = basePaise + floorRisePaise + plc.reduce((s, p) => s + p.amountPaise, 0) + parkingPaise;
  return {
    basePaise,
    floorRisePaisePerSqft: frRate,
    floorRisePaise,
    plc,
    parkingPaise,
    agreementValuePaise,
    effectiveRatePaisePerSqft: area > 0 ? Math.round(agreementValuePaise / area) : 0,
  };
}
