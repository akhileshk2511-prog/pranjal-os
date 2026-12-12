import type { Metadata } from 'next';
import { Suspense } from 'react';
import { withOrg } from '@/db/client';
import { PageHeader } from '@/components/app/page-header';
import { settingsAccess } from '@/modules/admin/access';
import { BackToSettings, NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';
import { ScriptEditor, type ScriptVersion } from '@/modules/scripts/components/script-editor';
import { listScripts, scriptVersions } from '@/modules/scripts/queries';

export const metadata: Metadata = { title: 'Call scripts' };

async function Body({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const access = await settingsAccess('call_queues');
  if (!access.allowed) return <NoAccess what="Call scripts" />;
  const { session } = access;
  const { id } = await searchParams;
  const data = await withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const scripts = await listScripts(tx);
    const versions: Record<string, ScriptVersion[]> = {};
    for (const s of scripts) {
      versions[s.name] = (await scriptVersions(tx, s.name)).map((v) => ({ id: v.id, version: v.version, updatedAt: v.updatedAt.toISOString(), isActive: v.isActive }));
    }
    return { scripts, versions };
  });
  // A version id from history resolves to its family's latest row.
  let selectedId = id ?? data.scripts[0]?.id ?? null;
  if (selectedId && !data.scripts.some((s) => s.id === selectedId)) {
    const fam = Object.entries(data.versions).find(([, vs]) => vs.some((v) => v.id === selectedId))?.[0];
    selectedId = data.scripts.find((s) => s.name === fam)?.id ?? data.scripts[0]?.id ?? null;
  }
  return <ScriptEditor scripts={data.scripts} versions={data.versions} selectedId={selectedId} canEdit={access.canEdit} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return (
    <>
      <BackToSettings />
      <PageHeader title="Call scripts" description="What callers say, section by section, with replies to common objections. Every save keeps the old version." />
      <SettingsBody>
        <Suspense fallback={<TableSkeleton />}>
          <Body searchParams={searchParams} />
        </Suspense>
      </SettingsBody>
    </>
  );
}
