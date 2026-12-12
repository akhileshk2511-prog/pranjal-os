import { redirect } from 'next/navigation';

// The nav's "Calling floor" entry: the floor lives at /app/calls (M6).
export default function Page() {
  redirect('/app/calls');
}
