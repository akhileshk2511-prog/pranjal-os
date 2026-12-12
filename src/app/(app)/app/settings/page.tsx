import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/lib/auth';
import type { AppModule } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { NoAccess, SettingsBody, TableSkeleton } from '@/modules/admin/components/settings-ui';

export const metadata: Metadata = { title: 'Settings' };

interface Entry {
  href: string;
  label: string;
  description: string;
  module: AppModule;
  milestone?: string;
}

const GROUPS: { id: string; label: string; entries: Entry[] }[] = [
  {
    id: 'organisation',
    label: 'Organisation',
    entries: [
      { href: '/app/settings/organisation', label: 'Organisation profile', description: 'Name, address, MahaRERA number, GSTIN, working hours', module: 'settings' },
      { href: '/app/settings/branches', label: 'Branches', description: 'Offices and their codes', module: 'settings' },
      { href: '/app/settings/teams', label: 'Teams', description: 'Sales, calling floor and other teams, members and leads', module: 'users' },
      { href: '/app/settings/users', label: 'People', description: 'Add people, set roles, branches, managers and territories', module: 'users' },
    ],
  },
  {
    id: 'access',
    label: 'Access and security',
    entries: [
      { href: '/app/settings/roles', label: 'Roles and permissions', description: 'What each role can view, create, edit, delete and export', module: 'roles' },
      { href: '/app/settings/audit', label: 'Audit log', description: 'Every change, export and sensitive view, searchable', module: 'audit' },
      { href: '/app/settings/api-keys', label: 'API keys', description: 'Keys for the public REST API and website forms', module: 'api_keys', milestone: 'M5' },
      { href: '/app/settings/security', label: 'Security and sessions', description: 'Signed-in devices and remote sign out', module: 'settings' },
    ],
  },
  {
    id: 'sales',
    label: 'Sales setup',
    entries: [
      { href: '/app/settings/pipelines', label: 'Pipelines and stages', description: 'Stages per deal type, required fields, lost reasons', module: 'settings', milestone: 'M4' },
      { href: '/app/settings/routing', label: 'Lead routing', description: 'Who gets which lead, SLA timers and escalation', module: 'routing', milestone: 'M4' },
      { href: '/app/settings/kiosk', label: 'Walk-in kiosk', description: 'Pair the front desk tablet, print the door QR code', module: 'walk_ins', milestone: 'M8' },
      { href: '/app/settings/privacy', label: 'Privacy and consent', description: 'Data requests under the DPDP Act, consent records, retention', module: 'contacts', milestone: 'M16' },
      { href: '/app/settings/dispositions', label: 'Call outcomes', description: 'Dispositions, hotkeys and retry timing for calls', module: 'calls', milestone: 'M6' },
      { href: '/app/settings/templates', label: 'Message templates', description: 'WhatsApp, SMS (DLT) and email templates with approval status', module: 'templates', milestone: 'M7' },
      { href: '/app/settings/integrations', label: 'Integrations', description: 'Portals, Meta, Google, telephony, WhatsApp', module: 'integrations', milestone: 'M5' },
    ],
  },
];

async function SettingsIndex() {
  const session = await requireSession();
  if (!can(session, 'settings', 'view')) return <NoAccess what="Settings" />;
  const groups = GROUPS.map((g) => ({ ...g, entries: g.entries.filter((e) => can(session, e.module, 'view')) })).filter((g) => g.entries.length);
  return (
    <>
      <PageHeader title="Settings" description={`Manage how ${session.orgName} runs on Pranjal OS.`} />
      <SettingsBody>
        <div className="flex flex-col gap-8">
          {groups.map((g) => (
            <section key={g.id} aria-labelledby={`sg-${g.id}`}>
              <h2 id={`sg-${g.id}`} className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">
                {g.label}
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-md border border-border bg-surface">
                {g.entries.map((e) => (
                  <li key={e.href}>
                    <Link href={e.href} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-surface-raised">
                      <span className="min-w-0 flex-1">
                        <span className="block text-ui font-medium text-fg">{e.label}</span>
                        <span className="block text-ui-sm text-fg-muted">{e.description}</span>
                      </span>
                      {e.milestone ? <Badge variant="brand">{e.milestone}</Badge> : null}
                      <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section aria-labelledby="sg-personal">
            <h2 id="sg-personal" className="mb-2 text-caption font-semibold uppercase tracking-wide text-fg-muted">Personal</h2>
            <ul className="overflow-hidden rounded-md border border-border bg-surface">
              <li>
                <Link href="/app/settings/profile" className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-neutral-50 dark:hover:bg-surface-raised">
                  <span className="min-w-0 flex-1">
                    <span className="block text-ui font-medium text-fg">Your profile</span>
                    <span className="block text-ui-sm text-fg-muted">Name, phone, language, theme and password</span>
                  </span>
                  <ChevronRight className="size-4 text-fg-muted" aria-hidden />
                </Link>
              </li>
            </ul>
          </section>
        </div>
      </SettingsBody>
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <SettingsIndex />
    </Suspense>
  );
}
