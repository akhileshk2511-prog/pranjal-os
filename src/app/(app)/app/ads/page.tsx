import { redirect } from 'next/navigation';

// Ad performance lives in Marketing, ROI and spend (M11).
export default function Page() {
  redirect('/app/marketing/roi');
}
