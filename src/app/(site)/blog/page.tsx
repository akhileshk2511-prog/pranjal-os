import type { Metadata } from 'next';
import Link from 'next/link';
import { siteUrl } from '@/modules/site/urls';
import { ContentPage } from '@/components/site/content/page-shell';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'News and notes on the Andheri West property market from Pranjal Properties.',
  alternates: { canonical: siteUrl('/blog') },
  robots: { index: false },
};

export default function BlogIndex() {
  return (
    <ContentPage crumbs={[{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }]} eyebrow="Blog" title="From the team">
      <div className="rounded-2xl border border-dashed border-line p-8 text-center">
        <p className="font-semibold text-ink">Posts are on their way.</p>
        <p className="mt-2 text-ui-sm text-slate">Meanwhile, read our <Link className="text-brand-600 underline" href="/guides">guides</Link> and <Link className="text-brand-600 underline" href="/areas">area guides</Link>.</p>
      </div>
    </ContentPage>
  );
}
