import { redirect } from 'next/navigation';

// The nav's old Dashboards address: dashboards live at /app/dashboard (M14).
export default function Page() {
  redirect('/app/dashboard');
}
