import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { AppShell } from '@/components/app/app-shell';
import { AppProviders } from '@/components/app/providers';
import { buildShellData } from '@/components/app/shell-data';
import { ShellSkeleton } from '@/components/app/shell-skeleton';
import { requireSession } from '@/lib/auth';

export const metadata: Metadata = {
  title: { default: 'Pranjal OS', template: '%s | Pranjal OS' },
  robots: { index: false, follow: false },
};

async function Shell({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const collapsed = (await cookies()).get('pos_sidebar')?.value === '1';
  return <AppShell data={buildShellData(session, collapsed)}>{children}</AppShell>;
}

export default function AppLayout({ children }: LayoutProps<'/app'>) {
  return (
    <AppProviders>
      <Suspense fallback={<ShellSkeleton />}>
        <Shell>{children}</Shell>
      </Suspense>
    </AppProviders>
  );
}
