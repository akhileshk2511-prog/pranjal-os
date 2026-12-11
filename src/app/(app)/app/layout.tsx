import type { Metadata } from 'next';
import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { AppShell } from '@/components/app/app-shell';
import { AppProviders } from '@/components/app/providers';
import { buildShellData } from '@/components/app/shell-data';
import { ShellSkeleton } from '@/components/app/shell-skeleton';
import { requireSession } from '@/lib/auth';
import { getMyProfile } from '@/modules/admin/users-queries';

export const metadata: Metadata = {
  title: { default: 'Pranjal OS', template: '%s | Pranjal OS' },
  robots: { index: false, follow: false },
};

async function Shell({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const [store, me, locale, messages] = await Promise.all([cookies(), getMyProfile(session), getLocale(), getMessages()]);
  const collapsed = store.get('pos_sidebar')?.value === '1';
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kolkata">
      <AppShell data={buildShellData(session, collapsed, me.availability)}>{children}</AppShell>
    </NextIntlClientProvider>
  );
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
