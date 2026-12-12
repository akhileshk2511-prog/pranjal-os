// Client's visit link (/v/{token}) from the WhatsApp confirmation: see the visit, pick another free slot, or cancel.
// Not indexed; the token is the only credential.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { Skeleton } from '@/components/ui/skeleton';
import { publicVisit } from '@/modules/visits/queries';
import { RescheduleForm } from '@/modules/visits/components/reschedule-form';
import { VISIT_STATUS_LABEL } from '@/modules/visits/types';

export const metadata: Metadata = { title: 'Your site visit', robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await publicVisit(token);
  if (!v) {
    return (
      <div className="space-y-2 text-center">
        <h1 className="font-display text-h3 font-bold">This link has expired</h1>
        <p className="text-sm text-fg-muted">Please message us on WhatsApp or call the office to change your visit.</p>
      </div>
    );
  }
  const live = v.status === 'scheduled' || v.status === 'confirmed' || v.status === 'requested';
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-fg-muted">Hi {v.clientFirstName}, your visit</p>
        <h1 className="font-display text-h3 font-bold" data-testid="visit-when">{live ? v.label : VISIT_STATUS_LABEL[v.status]}</h1>
        <p className="text-sm text-fg-muted">With {v.agentName} · Ref {v.code}</p>
      </div>
      {v.places.length > 0 && (
        <ul className="space-y-1 text-sm">
          {v.places.map((p, i) => (
            <li key={i} className="rounded-md border border-neutral-200 px-3 py-2">
              {p.title}
              {p.area ? <span className="block text-xs text-fg-muted">{p.area}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {v.meetingPoint && <p className="text-sm">Meet at: {v.meetingPoint}</p>}
      {live && v.canChange ? (
        <RescheduleForm token={token} slots={v.slots} />
      ) : live ? (
        <p className="text-sm text-fg-muted">Your visit is less than an hour away. To change it, please call or WhatsApp {v.agentName}.</p>
      ) : null}
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 bg-white px-5 py-8">
      <Logo height={30} />
      <Suspense fallback={<div className="space-y-2"><Skeleton className="h-6 w-40" /><Skeleton className="h-8 w-64" /><Skeleton className="h-24 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
      <p className="mt-auto text-xs text-fg-muted">Pranjal Properties, Andheri West, Mumbai. MahaRERA agent registration A51800000756.</p>
    </main>
  );
}
