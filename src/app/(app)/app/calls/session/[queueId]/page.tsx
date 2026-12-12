import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ChevronLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { DialerSession } from '@/modules/dialer/components/dialer-session';
import { loadSession } from '@/modules/dialer/setup';

export const metadata: Metadata = { title: 'Calling session' };

async function Body({ params, searchParams }: { params: Promise<{ queueId: string }>; searchParams: Promise<{ mode?: string }> }) {
  const session = await requireSession();
  const [{ queueId }, { mode }] = await Promise.all([params, searchParams]);
  if (!can(session, 'calls', 'create')) return <p className="px-6 text-ui text-fg-muted">You do not have permission to make calls.</p>;
  if (!/^[0-9a-f-]{36}$/i.test(queueId)) notFound();
  const data = await loadSession(session, queueId);
  if (!data) notFound();
  return (
    <>
      <PageHeader
        title={data.setup.queue.name}
        description={data.setup.script ? `Script: ${data.setup.script.name}` : 'No script attached'}
        actions={
          <Link href="/app/calls" className="flex items-center gap-1 text-ui text-fg-muted hover:text-fg">
            <ChevronLeft className="size-4" /> Calling floor
          </Link>
        }
      />
      <DialerSession
        setup={data.setup}
        userId={session.userId}
        pipelines={data.pipelines}
        lostReasons={data.lostReasons}
        initialMode={mode === 'power' ? 'power' : mode === 'preview' ? 'preview' : undefined}
      />
    </>
  );
}

export default function Page(props: { params: Promise<{ queueId: string }>; searchParams: Promise<{ mode?: string }> }) {
  return (
    <Suspense fallback={<div className="mx-4 h-96 animate-pulse rounded-md bg-neutral-50 md:mx-6 dark:bg-surface-raised" />}>
      <Body {...props} />
    </Suspense>
  );
}
