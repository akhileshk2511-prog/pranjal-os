// Visit DTOs shared by server and client.
export type VisitStatus = 'requested' | 'scheduled' | 'confirmed' | 'checked_in' | 'completed' | 'no_show' | 'cancelled' | 'rescheduled';
export type VisitType = 'site_visit' | 'home_visit' | 'video_tour' | 'office_meeting';

export const VISIT_STATUS_LABEL: Record<VisitStatus, string> = {
  requested: 'Requested',
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  completed: 'Done',
  no_show: 'No show',
  cancelled: 'Cancelled',
  rescheduled: 'Rescheduled',
};

export const VISIT_STATUS_TONE: Record<VisitStatus, string> = {
  requested: 'bg-amber-50 text-amber-800',
  scheduled: 'bg-sky-50 text-sky-800',
  confirmed: 'bg-emerald-50 text-emerald-800',
  checked_in: 'bg-violet-50 text-violet-800',
  completed: 'bg-neutral-100 text-neutral-700',
  no_show: 'bg-red-50 text-red-800',
  cancelled: 'bg-neutral-100 text-neutral-500',
  rescheduled: 'bg-neutral-100 text-neutral-500',
};

export interface SlotDTO {
  start: string;
  end: string;
  label: string;
}

export interface BookableListing {
  id: string;
  code: string;
  title: string;
  subtitle: string | null;
  score: number | null;
  pricePaise: number | null;
  rentPaise: number | null;
}

export interface BookingContext {
  lead: { id: string; code: string; name: string; contactId: string; doNotContact: boolean };
  agent: { id: string; name: string };
  agents: { id: string; name: string }[];
  slots: SlotDTO[];
  listings: BookableListing[];
  /** Listing ids preselected (top matches, else the listing the lead enquired about). */
  preselected: string[];
}

export interface VisitListingDTO {
  id: string; // visit_listings.id
  listingId: string | null;
  code: string | null;
  title: string | null;
  subtitle: string | null;
  lat: number | null;
  lng: number | null;
  status: string;
  sequence: number;
}

export interface VisitDTO {
  id: string;
  code: string;
  type: VisitType;
  status: VisitStatus;
  start: string;
  end: string;
  lead: { id: string; code: string } | null;
  contact: { id: string; name: string };
  agent: { id: string; name: string };
  meetingPoint: string | null;
  keyPickupNote: string | null;
  bookedVia: string;
  checkInAt: string | null;
  checkInDistanceM: number | null;
  listings: VisitListingDTO[];
  hasFeedback: boolean;
  revisitNumber: number;
  /** Start time has passed (computed on the server when read). */
  started: boolean;
}

export interface RouteDTO {
  date: string; // YYYY-MM-DD (IST)
  agent: { id: string; name: string };
  stops: (VisitDTO & { order: number; legM: number; legMinutes: number; tight: boolean })[];
  totalM: number;
}

export interface PublicVisitDTO {
  code: string;
  status: VisitStatus;
  start: string;
  end: string;
  label: string;
  clientFirstName: string;
  agentName: string;
  places: { title: string; area: string | null }[];
  meetingPoint: string | null;
  canChange: boolean;
  slots: SlotDTO[];
}
