// Timeline shared types (client and server safe).
import type { activityType } from '@/db/schema';

export type ActivityType = (typeof activityType.enumValues)[number];
export type TimelineSubjectType = 'lead' | 'contact' | 'listing';
export interface TimelineSubject {
  type: TimelineSubjectType;
  id: string;
}

export type TimelineFilter = 'all' | 'calls' | 'messages' | 'notes' | 'tasks' | 'visits' | 'system';

export interface TimelineItem {
  id: string;
  type: ActivityType;
  title: string;
  body: string | null;
  meta: Record<string, unknown>;
  occurredAt: string; // ISO
  isPinned: boolean;
  actorUserId: string | null;
  actorName: string | null;
  leadId: string | null;
  refTable: string | null;
  refId: string | null;
}

export interface TimelinePage {
  items: TimelineItem[];
  pinned: TimelineItem[];
  nextCursor: string | null;
}

/** Realtime event published on `lead:{id}` (and `org:{orgId}:leads` for list updates). */
export const TIMELINE_EVENT = 'activity.created';
export const LEAD_UPDATED_EVENT = 'lead.updated';
export const ACTIVITY_PINNED_EVENT = 'activity.pinned';

export interface MentionUser {
  id: string;
  fullName: string;
}
