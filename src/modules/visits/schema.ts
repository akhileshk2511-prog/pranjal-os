// Visit action inputs.
import { z } from 'zod';

const iso = z.string().datetime({ offset: true });
const uuid = z.string().uuid();

export const bookVisitInput = z.object({
  leadId: uuid,
  start: iso,
  durationMin: z.number().int().min(15).max(240).default(60),
  listingIds: z.array(uuid).max(8).default([]),
  agentUserId: uuid.optional(),
  type: z.enum(['site_visit', 'home_visit', 'video_tour', 'office_meeting']).default('site_visit'),
  meetingPoint: z.string().trim().max(300).optional(),
  keyPickupNote: z.string().trim().max(500).optional(),
  note: z.string().trim().max(2000).optional(),
  /** Book even when the agent already has a visit at that time. */
  force: z.boolean().optional(),
  /** Idempotency key from an offline client. */
  clientDeviceId: z.string().trim().max(80).optional(),
});
export type BookVisitInput = z.input<typeof bookVisitInput>;

export const rescheduleVisitInput = z.object({ id: uuid, start: iso, durationMin: z.number().int().min(15).max(240).optional(), force: z.boolean().optional() });
export const cancelVisitInput = z.object({ id: uuid, reason: z.string().trim().max(300).optional() });
export const statusInput = z.object({ id: uuid, status: z.enum(['confirmed', 'no_show']) });

export const checkInInput = z.object({
  id: uuid,
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  /** When the agent tapped check in (offline queue replays keep the original time). */
  at: iso.optional(),
});

export const feedbackItem = z.object({
  visitListingId: uuid,
  listingId: uuid.nullable(),
  shown: z.boolean().default(true),
  interestLevel: z.number().int().min(1).max(5).optional(),
  liked: z.string().trim().max(500).optional(),
  disliked: z.string().trim().max(500).optional(),
  budgetReaction: z.enum(['within', 'stretch', 'over']).optional(),
});

export const feedbackInput = z.object({
  id: uuid,
  items: z.array(feedbackItem).max(8).default([]),
  nextStep: z.enum(['second_visit', 'negotiate', 'more_options', 'thinking', 'not_interested']).default('thinking'),
  closeProbability: z.number().int().min(0).max(100).optional(),
  comments: z.string().trim().max(2000).optional(),
  shareWithOwner: z.boolean().default(false),
  /** Follow-up task due date; default next day 11:00 IST. */
  followUpAt: iso.optional(),
});
export type FeedbackInput = z.input<typeof feedbackInput>;

export const NEXT_STEP_LABEL: Record<z.infer<typeof feedbackInput>['nextStep'], string> = {
  second_visit: 'Wants a second visit',
  negotiate: 'Ready to negotiate',
  more_options: 'Show more options',
  thinking: 'Thinking it over',
  not_interested: 'Not interested',
};

export const publicRescheduleInput = z.object({ token: z.string().min(16).max(64), start: iso });
export const publicCancelInput = z.object({ token: z.string().min(16).max(64), reason: z.string().trim().max(300).optional() });
