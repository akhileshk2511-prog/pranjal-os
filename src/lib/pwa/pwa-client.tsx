'use client';
// Mounted once in the admin shell. Registers the app service worker (production only), shows a thin banner when
// the phone goes offline, and sends field actions saved offline (visit check-ins and feedback) as soon as the
// network is back, on any screen. The queue module is only downloaded when something is actually waiting.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { CloudOff } from 'lucide-react';
import { toast } from 'sonner';

const VISIT_QUEUE_KEY = 'pos.visits.queue.v1';

function hasQueued(): boolean {
  try {
    const raw = localStorage.getItem(VISIT_QUEUE_KEY);
    return !!raw && raw !== '[]';
  } catch {
    return false;
  }
}

function subscribeOnline(cb: () => void): () => void {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/** Strings come from the server in the user's language, so no translation runtime ships to the browser. */
export function PwaClient({ offlineText, syncedText }: { offlineText: string; syncedText: string }) {
  const router = useRouter();
  const offline = React.useSyncExternalStore(subscribeOnline, () => !navigator.onLine, () => false);

  React.useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/app-sw.js', { scope: '/app' }).catch(() => {});
    }
  }, []);

  React.useEffect(() => {
    let alive = true;
    const flush = async () => {
      if (!hasQueued() || !navigator.onLine) return;
      const q = await import('@/modules/visits/components/offline-queue');
      const n = await q.flushQueue().catch(() => 0);
      if (alive && n > 0) {
        toast.success(syncedText.replace('{n}', String(n)));
        router.refresh();
      }
    };
    const up = () => void flush();
    window.addEventListener('online', up);
    void flush();
    return () => {
      alive = false;
      window.removeEventListener('online', up);
    };
  }, [router, syncedText]);

  if (!offline) return null;
  return (
    <div
      role="status"
      data-testid="offline-banner"
      className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-2 bg-warning/15 px-4 py-2 text-ui-sm text-warning-text backdrop-blur pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <CloudOff className="size-4" aria-hidden /> {offlineText}
    </div>
  );
}
