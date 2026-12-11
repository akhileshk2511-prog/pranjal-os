'use client';
import { toast } from 'sonner';
import { useRealtime } from '@/lib/realtime/client';

/** Shows server-pushed toasts (worker results, assignments) for the signed-in user. */
export function RealtimeToasts({ userId }: { userId: string }) {
  useRealtime(`user:${userId}`, (e) => {
    if (e.event !== 'toast') return;
    const d = (e.data ?? {}) as { title?: string; description?: string; tone?: 'success' | 'error' | 'info' };
    const title = d.title ?? 'Update';
    const opts = d.description ? { description: d.description } : undefined;
    if (d.tone === 'success') toast.success(title, opts);
    else if (d.tone === 'error') toast.error(title, opts);
    else toast(title, opts);
  });
  return null;
}
