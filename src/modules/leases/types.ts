import type { DepositAccount, DepositEvent, DepositSummary } from '@/modules/deposits/service';
import type { LeaseStatus, RenewalStatus } from './service';

export type RegistrationStatus = 'not_started' | 'scheduled' | 'registered' | 'not_required';
export type PoliceVerification = 'not_started' | 'submitted' | 'verified' | 'not_required';
export type PartyRole = 'licensor' | 'licensee' | 'occupant' | 'guarantor' | 'poa_holder';
export type AgreementType = 'leave_and_licence' | 'commercial_lease' | 'rental_agreement';

export const REGISTRATION_LABEL: Record<RegistrationStatus, string> = {
  not_started: 'Not started',
  scheduled: 'Appointment booked',
  registered: 'Registered',
  not_required: 'Not required',
};

export const POLICE_LABEL: Record<PoliceVerification, string> = {
  not_started: 'Not started',
  submitted: 'Submitted',
  verified: 'Verified',
  not_required: 'Not required',
};

export const ROLE_LABEL: Record<PartyRole, string> = {
  licensor: 'Licensor (landlord)',
  licensee: 'Licensee (tenant)',
  occupant: 'Occupant',
  guarantor: 'Guarantor',
  poa_holder: 'POA holder',
};

export const AGREEMENT_LABEL: Record<AgreementType, string> = {
  leave_and_licence: 'Leave and licence',
  commercial_lease: 'Commercial lease',
  rental_agreement: 'Rental agreement',
};

export interface LeaseRow {
  id: string;
  code: string;
  status: LeaseStatus;
  renewalStatus: RenewalStatus;
  startDate: string;
  endDate: string;
  daysLeft: number;
  rentPaiseMonthly: number;
  depositPaise: number;
  place: string;
  microMarket: string | null;
  listingCode: string | null;
  licensee: string | null;
  licensor: string | null;
  agentName: string | null;
  registrationStatus: RegistrationStatus;
  policeVerification: PoliceVerification;
}

export interface LeaseParty {
  id: string;
  contactId: string;
  name: string;
  phoneMasked: string | null;
  role: PartyRole;
  isPrimary: boolean;
}

export interface ScheduleRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  amountPaise: number;
  paidPaise: number;
  status: 'upcoming' | 'due' | 'paid' | 'partial' | 'overdue' | 'waived';
}

export interface LedgerGroup {
  entryGroupId: string;
  receiptNo: string;
  event: DepositEvent;
  amountPaise: number;
  occurredAt: string;
  reference: string | null;
  note: string | null;
  hasProof: boolean;
  lines: { account: DepositAccount; side: 'debit' | 'credit'; amountPaise: number }[];
  byName: string | null;
}

export interface LeaseDetail extends LeaseRow {
  propertyId: string;
  listingId: string | null;
  agentUserId: string | null;
  agreementType: AgreementType;
  lockInMonths: number | null;
  lockInEndsOn: string | null;
  noticePeriodDays: number;
  noticeBy: string;
  escalationPercent: number | null;
  escalationEveryMonths: number | null;
  maintenanceBy: string;
  rentDueDay: number;
  registrationNumber: string | null;
  registeredAt: string | null;
  policeVerificationRef: string | null;
  brokeragePaise: number | null;
  notes: string | null;
  renewedFrom: { id: string; code: string } | null;
  renewedTo: { id: string; code: string; status: LeaseStatus } | null;
  parties: LeaseParty[];
  schedule: ScheduleRow[];
  ledger: LedgerGroup[];
  deposit: DepositSummary;
}

export interface LeaseStats {
  active: number;
  due90: number;
  due30: number;
  registrationPending: number;
  policePending: number;
  depositsHeldPaise: number;
}
