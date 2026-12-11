// Contacts: client-safe constants and inputs.
import { z } from 'zod';

export const CONTACT_ROLES = ['lead', 'buyer', 'tenant', 'owner', 'landlord', 'co_broker', 'partner', 'vendor', 'developer', 'other'] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];
export const ROLE_LABEL: Record<ContactRole, string> = {
  lead: 'Lead', buyer: 'Buyer', tenant: 'Tenant', owner: 'Owner', landlord: 'Landlord', co_broker: 'Co-broker',
  partner: 'Partner', vendor: 'Vendor', developer: 'Developer', other: 'Other',
};
/** Badge variant per role chip. */
export const ROLE_VARIANT: Record<ContactRole, 'brand' | 'success' | 'info' | 'warning' | 'accent' | 'neutral'> = {
  lead: 'brand', buyer: 'success', tenant: 'info', owner: 'warning', landlord: 'warning', co_broker: 'accent',
  partner: 'accent', vendor: 'neutral', developer: 'neutral', other: 'neutral',
};

export const contactTagInput = z.object({ contactIds: z.array(z.uuid()).min(1).max(5000), tag: z.string().trim().min(1).max(40) });
export const contactUntagInput = z.object({ contactId: z.uuid(), tagId: z.uuid() });
export const contactRolesInput = z.object({ contactId: z.uuid(), roles: z.array(z.enum(CONTACT_ROLES)).min(1).max(10) });
