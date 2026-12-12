// Public NPS survey (/nps/{token}) from the WhatsApp or email link. Not indexed; the token is the only credential.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { Skeleton } from '@/components/ui/skeleton';
import { NpsForm } from '@/modules/nps/components/nps-form';
import { publicSurvey } from '@/modules/nps/queries';

export const metadata: Metadata = { title: 'How did we do?', robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await publicSurvey(token);
  if (!s) {
    return (
      <div className="space-y-2 text-center">
        <h1 className="font-display text-h3 font-bold">This link has expired</h1>
        <p className="text-sm text-fg-muted">Thank you for thinking of us.</p>
      </div>
    );
  }
  if (s.answered) {
    return (
      <div className="space-y-1" data-testid="nps-thanks">
        <h1 className="font-display text-h3 font-bold">Thank you, {s.firstName}</h1>
        <p className="text-sm text-fg-muted">We already have your answer.</p>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <h1 className="font-display text-h3 font-bold">Hi {s.firstName}, how did we do?</h1>
      <NpsForm token={token} />
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 bg-white px-5 py-8">
      <Logo height={30} />
      <Suspense fallback={<div className="space-y-2"><Skeleton className="h-8 w-64" /><Skeleton className="h-32 w-full" /></div>}>
        <Body params={params} />
      </Suspense>
      <p className="mt-auto text-xs text-fg-muted">Pranjal Properties, Andheri West, Mumbai.</p>
    </main>
  );
}
