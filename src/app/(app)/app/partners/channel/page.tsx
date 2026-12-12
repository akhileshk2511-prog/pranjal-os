import type { Metadata } from 'next';
import { PartnersListPage } from '@/modules/partners-admin/components/partner-pages';

export const metadata: Metadata = { title: 'Channel partners' };

export default function Page() {
  return <PartnersListPage kind="channel_partner" />;
}
