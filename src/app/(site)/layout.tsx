import Link from 'next/link';
import { Suspense } from 'react';
import { SiteTracking } from '@/components/site/consent';
import { ActionDock } from '@/components/site/action-dock';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { SiteMotion } from '@/components/site/site-motion';
import { getSiteMenus } from '@/modules/cms/menus/public';
import { getSiteSettingsFor } from '@/modules/cms/settings/public';
import { getSiteOrg } from '@/modules/site/org';

/** Public website shell: light theme only, no client providers, no Motion JS. Menus and the notice bar come from the CMS. */
export default async function SiteLayout({ children }: LayoutProps<'/'>) {
  const org = await getSiteOrg();
  const [menus, settings] = await Promise.all([getSiteMenus(), getSiteSettingsFor(org.id)]);
  const notice = settings.announcement.enabled && settings.announcement.text ? settings.announcement : null;
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink antialiased">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:shadow-lg">
        Skip to content
      </a>
      {notice ? (
        <div className="bg-navy text-center text-ui-sm text-white" data-testid="site-notice">
          <p className="mx-auto max-w-7xl px-4 py-2">
            {notice.href ? (
              <Link href={notice.href} prefetch={false} className="font-medium underline-offset-4 hover:underline">{notice.text}</Link>
            ) : (
              notice.text
            )}
          </p>
        </div>
      ) : null}
      <SiteHeader org={org} {...(menus.header ? { nav: menus.header } : {})} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter org={org} {...(menus.footer ? { columns: menus.footer } : {})} />
      <ActionDock org={org} />
      <Suspense fallback={null}>
        <SiteMotion />
      </Suspense>
      <SiteTracking />
    </div>
  );
}
