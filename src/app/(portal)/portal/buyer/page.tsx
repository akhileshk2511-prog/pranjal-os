import { redirect } from 'next/navigation';

// Buyers and tenants share one portal.
export default function BuyerPortalPage() {
  redirect('/portal/tenant');
}
