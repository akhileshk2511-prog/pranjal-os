import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/brand/logo';
import { getPortalSession, portalHome } from '@/modules/portal/auth';
import { safePortalNext } from '@/modules/portal/auth/token';
import { PortalLoginForm } from '@/modules/portal/shell/login-form';

export const metadata = { title: 'Sign in' };

async function Form({ searchParams }: { searchParams: PageProps<'/portal/login'>['searchParams'] }) {
  const [s, sp] = await Promise.all([getPortalSession(), searchParams]);
  const next = safePortalNext(typeof sp.next === 'string' ? sp.next : null);
  if (s) redirect(next ?? portalHome(s.kind));
  return <PortalLoginForm next={next} />;
}

export default function PortalLoginPage({ searchParams }: PageProps<'/portal/login'>) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 bg-white px-5 py-10" data-testid="portal-login">
      <Logo height={40} priority />
      <div className="space-y-1">
        <h1 className="font-display text-h2 font-bold">Sign in to your portal</h1>
        <p className="text-ui text-fg-muted">For property owners, tenants, buyers and partners. No password needed.</p>
      </div>
      <Suspense fallback={<div className="h-40" aria-busy="true" />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
