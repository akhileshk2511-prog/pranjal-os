import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { TableSkeleton } from '@/modules/admin/components/settings-ui';
import { TemplatesBody } from '@/modules/templates/components/templates-body';

export const metadata: Metadata = { title: 'Message templates' };

export default function Page() {
  return (
    <>
      <PageHeader title="Message templates" description="WhatsApp, SMS and email templates with merge fields, fallbacks and approval status." />
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 md:px-6">
        <Suspense fallback={<TableSkeleton />}>
          <TemplatesBody />
        </Suspense>
      </div>
    </>
  );
}
