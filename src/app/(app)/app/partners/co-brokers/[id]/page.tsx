import type { Metadata } from 'next';
import { PartnerDetailPage } from '@/modules/partners-admin/components/partner-pages';

export const metadata: Metadata = { title: 'Co-brokers' };

export default function Page(props: PageProps<'/app/partners/co-brokers/[id]'>) {
  return <PartnerDetailPage kind="co_broker" params={props.params} />;
}
