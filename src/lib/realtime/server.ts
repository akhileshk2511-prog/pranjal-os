// Server helpers: publish an event to a topic. Usable from server actions, route handlers and the worker.
import { realtimeAdapter, type Topic } from '@/integrations/realtime';

export type { RealtimeEvent, Topic } from '@/integrations/realtime';

export const topics = {
  org: (orgId: string) => `org:${orgId}` as const,
  orgLeads: (orgId: string) => `org:${orgId}:leads` as const,
  board: (orgId: string, pipelineId: string) => `org:${orgId}:board:${pipelineId}` as const,
  user: (userId: string) => `user:${userId}` as const,
  lead: (leadId: string) => `lead:${leadId}` as const,
  owner: (contactId: string) => `owner:${contactId}` as const,
  presence: (key: string) => `presence:${key}` as const,
};

export async function publish<T>(topic: Topic, event: string, data: T): Promise<void> {
  await realtimeAdapter().publish(topic, event, data);
}

/** Shows a toast for one user (worker results, job progress, assignment notices). */
export function toastUser(
  userId: string,
  toast: { title: string; description?: string; tone?: 'info' | 'success' | 'warning' | 'error' },
): Promise<void> {
  return publish(topics.user(userId), 'toast', toast);
}
