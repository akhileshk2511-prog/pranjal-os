// Loads a unit with its scheme and bank accounts, then runs the pricing and cost sheet engines.
import 'server-only';
import { sql } from 'drizzle-orm';
import type { Tx } from '@/db/client';
import type { BuyerProfile } from '@/lib/calculators/stamp-duty';
import { priceUnit, type FloorRiseRule, type OtherCharge, type PlcRule } from '@/modules/pricing/engine';
import { generateCostSheet, type BankPurpose, type CostSheet, type GstMode } from './engine';

export interface UnitContext {
  id: string;
  unitNumber: string;
  status: string;
  carpetSqft: number;
  bhk: number | null;
  unitType: string | null;
  floorNumber: number;
  floorRiseOverride: number | null;
  plcKeys: string[];
  holdLeadId: string | null;
  holdExpiresAt: string | null;
  towerId: string;
  towerName: string;
  projectId: string;
  projectName: string;
  projectStatus: string;
  possessionDate: string | null;
  reraNumbers: string[];
  developerName: string | null;
  scheme: {
    id: string;
    name: string;
    baseRatePaisePerSqft: number;
    floorRiseRules: FloorRiseRule[];
    plcRules: PlcRule[];
    parkingPaise: number | null;
    otherCharges: OtherCharge[];
  } | null;
  banks: { id: string; label: string; bankName: string; accountName: string; accountNumberMasked: string; ifsc: string; purpose: BankPurpose }[];
}

type Row = {
  id: string; unit_number: string; status: string; carpet_sqft: string | null; bhk: string | null; unit_type: string | null;
  floor_number: number; floor_rise: string | null; plc_keys: string[]; hold_lead_id: string | null; hold_expires_at: string | null;
  tower_id: string; tower_name: string; project_id: string; project_name: string; project_status: string; possession_date: string | null;
  rera_numbers: string[]; developer_name: string | null;
  scheme: UnitContext['scheme'] | null;
};

export async function loadUnit(tx: Tx, unitId: string): Promise<UnitContext | null> {
  const rows = (await tx.execute<Row>(sql`
    select u.id, u.unit_number, u.status, u.carpet_sqft, u.bhk, u.unit_type, f.number as floor_number,
      f.floor_rise_paise_per_sqft as floor_rise, u.plc_keys, u.hold_lead_id, u.hold_expires_at,
      t.id as tower_id, t.name as tower_name, p.id as project_id, p.name as project_name, p.status as project_status,
      coalesce(t.possession_date, p.possession_date)::text as possession_date, p.rera_numbers, d.name as developer_name,
      (select json_build_object('id', s.id, 'name', s.name, 'baseRatePaisePerSqft', s.base_rate_paise_per_sqft,
          'floorRiseRules', s.floor_rise_rules, 'plcRules', s.plc_rules, 'parkingPaise', s.parking_paise, 'otherCharges', s.other_charges)
        from pricing_schemes s
        where s.deleted_at is null and s.is_active and (s.id = u.pricing_scheme_id or (u.pricing_scheme_id is null and s.project_id = p.id))
        order by (s.id = u.pricing_scheme_id) desc nulls last, s.created_at desc limit 1) as scheme
    from units u
    join floors f on f.id = u.floor_id
    join towers t on t.id = u.tower_id
    join projects p on p.id = u.project_id
    left join developers d on d.id = p.developer_id
    where u.id = ${unitId} and u.deleted_at is null`)) as unknown as Row[];
  const r = rows[0];
  if (!r) return null;
  const banks = (await tx.execute<UnitContext['banks'][number]>(sql`
    select distinct on (purpose) id, label, bank_name as "bankName", account_name as "accountName",
      account_number_masked as "accountNumberMasked", ifsc, purpose
    from bank_accounts where deleted_at is null and is_active and (project_id = ${r.project_id} or project_id is null)
    order by purpose, (project_id is null), created_at`)) as unknown as UnitContext['banks'];
  return {
    id: r.id,
    unitNumber: r.unit_number,
    status: r.status,
    carpetSqft: Number(r.carpet_sqft ?? 0),
    bhk: r.bhk === null ? null : Number(r.bhk),
    unitType: r.unit_type,
    floorNumber: r.floor_number,
    floorRiseOverride: r.floor_rise === null ? null : Number(r.floor_rise),
    plcKeys: r.plc_keys ?? [],
    holdLeadId: r.hold_lead_id,
    holdExpiresAt: r.hold_expires_at,
    towerId: r.tower_id,
    towerName: r.tower_name,
    projectId: r.project_id,
    projectName: r.project_name,
    projectStatus: r.project_status,
    possessionDate: r.possession_date,
    reraNumbers: r.rera_numbers ?? [],
    developerName: r.developer_name,
    scheme: r.scheme
      ? { ...r.scheme, baseRatePaisePerSqft: Number(r.scheme.baseRatePaisePerSqft), parkingPaise: r.scheme.parkingPaise === null ? null : Number(r.scheme.parkingPaise) }
      : null,
    banks,
  };
}

export function gstModeFor(projectStatus: string): GstMode {
  return projectStatus === 'ready' || projectStatus === 'completed' ? 'ready' : 'under_construction';
}

export function quote(u: UnitContext, opts: { discountPaise?: number; buyer?: BuyerProfile }): CostSheet | null {
  if (!u.scheme) return null;
  const price = priceUnit(u.scheme, { carpetSqft: u.carpetSqft, floorNumber: u.floorNumber, plcKeys: u.plcKeys, floorRiseOverridePaisePerSqft: u.floorRiseOverride });
  const banks: Partial<Record<BankPurpose, string>> = {};
  for (const b of u.banks) banks[b.purpose] = b.id;
  return generateCostSheet({
    price,
    carpetSqft: u.carpetSqft,
    otherCharges: u.scheme.otherCharges,
    gstMode: gstModeFor(u.projectStatus),
    banks,
    ...(opts.discountPaise !== undefined ? { discountPaise: opts.discountPaise } : {}),
    ...(opts.buyer ? { buyer: opts.buyer } : {}),
  });
}

export function unitLabel(u: Pick<UnitContext, 'towerName' | 'unitNumber'>): string {
  return `${u.towerName} ${u.unitNumber}`;
}
