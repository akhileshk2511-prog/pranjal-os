import type { Metadata } from 'next';
import { PartnerDetailPage } from '@/modules/partners-admin/components/partner-pages';

export const metadata: Metadata = { title: 'Channel partners' };

export default function Page(props: PageProps<'/app/partners/channel/[id]'>) {
  return <PartnerDetailPage kind="channel_partner" params={props.params} />;
}
