// Dev mailbox: every email the mock provider "sent". Nothing here left the machine.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/lib/auth';
import { listMailbox } from '@/integrations/email';
import { NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { playgroundAllowed } from '@/modules/lead-sources/access';
import { MailboxView } from '@/modules/email-campaigns/components/mailbox-view';

export const metadata: Metadata = { title: 'Dev mailbox' };

async function Body() {
  const s = await requireSession();
  if (!playgroundAllowed(s)) return <NoAccess what="The dev mailbox" />;
  const mails = await listMailbox(100);
  return <MailboxView mails={mails.map((m) => ({ id: m.id, at: m.at, to: m.to.email, from: m.from.name ?? m.from.email, subject: m.subject, html: m.html, headers: m.headers ?? {} }))} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Dev mailbox" description="Emails sent by the mock provider. Set LIVE_MODE=true and a provider key to send real email." actions={<Badge variant="warning">Development only</Badge>} />
      <SettingsBody>
        <Suspense fallback={<TableSkeleton />}>
          <Body />
        </Suspense>
      </SettingsBody>
    </>
  );
}
