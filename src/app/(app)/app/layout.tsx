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
import { PwaClient } from '@/lib/pwa/pwa-client';
import { getMyProfile } from '@/modules/admin/users-queries';

export const metadata: Metadata = {
  title: { default: 'Pranjal OS', template: '%s | Pranjal OS' },
  robots: { index: false, follow: false },
  manifest: '/app.webmanifest',
  appleWebApp: { capable: true, title: 'Pranjal OS', statusBarStyle: 'default' },
  icons: { apple: '/icons/apple-touch-180.png' },
};

async function Shell({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const [store, me, locale, messages] = await Promise.all([cookies(), getMyProfile(session), getLocale(), getMessages()]);
  const collapsed = store.get('pos_sidebar')?.value === '1';
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kolkata">
      <AppShell data={buildShellData(session, collapsed, me.availability, navLabel(messages, locale))}>{children}</AppShell>
      <PwaClient offlineText={pwaText(messages, 'offlineBanner')} syncedText={pwaText(messages, 'synced')} />
    </NextIntlClientProvider>
  );
}

/** Nav label lookup from the loaded messages; English keeps the labels in nav-config.ts. */
function navLabel(messages: Record<string, unknown>, locale: string): ((key: string) => string | null) | undefined {
  if (locale === 'en') return undefined;
  const nav = messages.nav as Record<string, unknown> | undefined;
  return (key) => {
    let v: unknown = nav;
    for (const part of key.split('.')) v = v && typeof v === 'object' ? (v as Record<string, unknown>)[part] : undefined;
    return typeof v === 'string' ? v : null;
  };
}

function pwaText(messages: Record<string, unknown>, key: 'offlineBanner' | 'synced'): string {
  const v = (messages.pwa as Record<string, unknown> | undefined)?.[key];
  return typeof v === 'string' ? v : key === 'synced' ? '{n} saved items sent' : 'You are offline';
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
