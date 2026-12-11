// In-app notification: a notifications row (bell) plus a live toast. Push, email and WhatsApp channels are mocks
// until M7 wires the messaging adapters; they only log in development.
import { notifications } from '@/db/schema';
import type { Tx } from '@/db/client';
import { toastUser } from '@/lib/realtime/server';

export interface NotifyInput {
  orgId: string;
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  url?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  tone?: 'info' | 'success' | 'warning' | 'error';
  channels?: ('in_app' | 'push' | 'email' | 'whatsapp')[];
}

export async function notify(tx: Tx, n: NotifyInput): Promise<string> {
  const [row] = await tx
    .insert(notifications)
    .values({
      organisationId: n.orgId,
      userId: n.userId,
      type: n.type,
      title: n.title,
      body: n.body ?? null,
      url: n.url ?? null,
      entityType: n.entityType ?? null,
      entityId: n.entityId ?? null,
    })
    .returning({ id: notifications.id });
  void toastUser(n.userId, { title: n.title, description: n.body ?? undefined, tone: n.tone ?? 'info' }).catch(() => {});
  for (const ch of n.channels ?? []) {
    if (ch !== 'in_app' && process.env.NODE_ENV !== 'test') console.log(`[notify:${ch}:mock] to ${n.userId}: ${n.title}`);
  }
  return row!.id;
}
