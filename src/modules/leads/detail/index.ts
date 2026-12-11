// Public surface of the lead record (client safe).
// C1: mount <LeadPanel leadId={id} onNavigate={open} /> in the list DetailPanel, call prefetchLead(queryClient, id)
// on row hover/focus, and store the visible order as JSON string[] in sessionStorage 'lead-list-order'.
export { LeadPanel, LeadRecordSkeleton } from './components/lead-panel';
export { LeadRecordView } from './components/lead-record';
export { LEAD_ORDER_KEY, readLeadOrder, neighbours } from './nav';
export { LeadPageClient } from './components/lead-page-client';
export { useLead, patchLead } from './components/use-lead';
export { leadKeys, prefetchLead } from './keys';
export type { LeadRecord, Requirement, UtmTouch } from './types';
