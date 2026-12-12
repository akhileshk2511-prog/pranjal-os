import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { siteOrgId } from '@/modules/site/org';
import { CheckInForm } from '@/modules/walkins/components/checkin-form';
import { branchByCode } from '@/modules/walkins/kiosk-auth';
import { kioskPageData } from '@/modules/walkins/kiosk-data';
import { qrOtpEnabled } from '@/modules/walkins/otp';

async function QrBody({ params }: { params: Promise<{ branch: string }> }) {
  const { branch: code } = await params;
  const orgId = await siteOrgId();
  const branch = await branchByCode(orgId, code);
  if (!branch) notFound();
  const { orgName, areas } = await kioskPageData(orgId);
  const slug = branch.code.toLowerCase();
  return (
    <main className="min-h-dvh" data-testid="door-qr">
      <CheckInForm
        mode="qr"
        endpoint={`/api/kiosk/q/${slug}`}
        otpEndpoint={qrOtpEnabled() ? `/api/kiosk/q/${slug}/otp` : null}
        areas={areas}
        orgName={orgName}
        branchName={branch.name}
      />
    </main>
  );
}

export default function DoorQrPage({ params }: PageProps<'/kiosk/q/[branch]'>) {
  return (
    <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
      <QrBody params={params} />
    </Suspense>
  );
}
