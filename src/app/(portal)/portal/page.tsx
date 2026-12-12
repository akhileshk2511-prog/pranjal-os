import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getPortalSession, portalHome, PORTAL_KINDS, type PortalKind } from '@/modules/portal/auth';
import { PortalSkeleton } from '@/modules/portal/shell/portal-shell';
import { SwitchPrompt } from '@/modules/portal/shell/switch-prompt';

async function Body({ searchParams }: { searchParams: PageProps<'/portal'>['searchParams'] }) {
  const [s, sp] = await Promise.all([getPortalSession(), searchParams]);
  if (!s) redirect('/portal/login');
  const want = typeof sp.switch === 'string' && (PORTAL_KINDS as readonly string[]).includes(sp.switch) ? (sp.switch as PortalKind) : null;
  if (want && want !== s.kind && s.otherKinds.some((o) => o.kind === want)) return <SwitchPrompt kind={want} current={s.kind} />;
  redirect(portalHome(s.kind));
}

export default function PortalIndex({ searchParams }: PageProps<'/portal'>) {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Body searchParams={searchParams} />
    </Suspense>
  );
}
