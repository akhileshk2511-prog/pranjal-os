import type { Metadata } from 'next';
import { PartnersListPage } from '@/modules/partners-admin/components/partner-pages';

export const metadata: Metadata = { title: 'Co-brokers' };

export default function Page() {
  return <PartnersListPage kind="co_broker" />;
}
