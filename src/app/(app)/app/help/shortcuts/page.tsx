import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { ShortcutTable } from '@/components/app/shortcut-sheet';

export const metadata: Metadata = { title: 'Keyboard shortcuts' };

export default function ShortcutsPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Keyboard shortcuts" description="Press ? anywhere in the app to see these." />
      <div className="px-4 pb-10 md:px-6">
        <ShortcutTable />
      </div>
    </div>
  );
}
