import { Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { PairForm } from '@/modules/walkins/components/pair-form';

async function PairBody({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const sp = await searchParams;
  const code = typeof sp.code === 'string' ? sp.code.slice(0, 20) : '';
  return <PairForm initialCode={code} />;
}

export default function PairPage({ searchParams }: PageProps<'/kiosk/pair'>) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <Logo height={40} />
      <div>
        <h1 className="font-display text-h1 font-bold">Set up this tablet</h1>
        <p className="mt-1 text-body text-fg-muted">Enter the pairing code from Settings, Kiosk. The code works once and expires after 15 minutes.</p>
      </div>
      <Suspense fallback={null}>
        <PairBody searchParams={searchParams as Promise<{ code?: string | string[] }>} />
      </Suspense>
    </main>
  );
}
