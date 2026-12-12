import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/lib/auth';
import { NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { playgroundAllowed } from '@/modules/lead-sources/access';
import { Playground } from '@/modules/lead-sources/components/playground';

export const metadata: Metadata = { title: 'Integrations Playground' };

async function Body() {
  const s = await requireSession();
  if (!playgroundAllowed(s)) return <NoAccess what="The Integrations Playground" />;
  return (
    <>
      <PageHeader
        title="Integrations Playground"
        description={<>Fire fake leads through every inbound channel. See results in <Link className="text-primary hover:underline" href="/app/settings/integrations">Settings, Integrations</Link>.</>}
        actions={<Badge variant="warning">Development only</Badge>}
      />
      <SettingsBody>
        <Playground />
      </SettingsBody>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Body />
    </Suspense>
  );
}
