import { SiteTracking } from '@/components/site/consent';
import { SiteFooter } from '@/components/site/site-footer';
import { SiteHeader } from '@/components/site/site-header';
import { getSiteOrg } from '@/modules/site/org';

/** Public website shell: light theme only, no client providers, no Motion JS. */
export default async function SiteLayout({ children }: LayoutProps<'/'>) {
  const org = await getSiteOrg();
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:shadow-lg">
        Skip to content
      </a>
      <SiteHeader org={org} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter org={org} />
      <SiteTracking />
    </div>
  );
}
