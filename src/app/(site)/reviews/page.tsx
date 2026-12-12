import type { Metadata } from 'next';
import { siteUrl } from '@/modules/site/urls';
import { ContentPage, DraftNote } from '@/components/site/content/page-shell';

export const metadata: Metadata = {
  title: 'Client reviews',
  description: 'Reviews of Pranjal Properties from clients on Google.',
  alternates: { canonical: siteUrl('/reviews') },
};

export default function ReviewsPage() {
  return (
    <ContentPage
      crumbs={[{ name: 'Home', path: '/' }, { name: 'Reviews', path: '/reviews' }]}
      eyebrow="Reviews"
      title="What clients say"
      intro={<p>We only show real reviews, published by clients on Google.</p>}
    >
      <div className="rounded-3xl bg-ivory p-10 text-center ring-1 ring-sand-line">
        <p className="font-display text-h3 font-bold text-ink">Google reviews will appear here.</p>
        <p className="mt-2 text-ui-sm text-slate">[Link to the Pranjal Properties Google profile, to be added]</p>
      </div>
      <div className="mt-6"><DraftNote>Reviews sync from Google once the profile is connected. No reviews are written or edited by us.</DraftNote></div>
    </ContentPage>
  );
}
