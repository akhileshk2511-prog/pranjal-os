import Link from 'next/link';
import { Suspense } from 'react';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { CheckInForm } from '@/modules/walkins/components/checkin-form';
import { branchById, resolveKiosk } from '@/modules/walkins/kiosk-auth';
import { kioskPageData } from '@/modules/walkins/kiosk-data';

async function KioskBody() {
  const kiosk = await resolveKiosk();
  if (!kiosk) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6 text-center" data-testid="kiosk-unpaired">
        <Logo height={48} />
        <h1 className="font-display text-h1 font-bold">This tablet is not set up yet</h1>
        <p className="text-body-lg text-fg-muted">A director can create a pairing code in Settings, Kiosk. Then enter it here.</p>
        <Button asChild size="lg" className="min-h-14 px-8 text-body-lg">
          <Link href="/kiosk/pair">Enter pairing code</Link>
        </Button>
      </main>
    );
  }
  const [{ orgName, areas }, branch] = await Promise.all([kioskPageData(kiosk.orgId), branchById(kiosk.orgId, kiosk.branchId)]);
  return (
    <main className="min-h-dvh" data-testid="kiosk">
      <CheckInForm mode="kiosk" endpoint="/api/kiosk/walk-ins" areas={areas} orgName={orgName} branchName={branch?.name ?? null} />
    </main>
  );
}

export default function KioskPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <KioskBody />
    </Suspense>
  );
}
