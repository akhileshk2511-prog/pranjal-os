import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { ShortcutTable } from '@/components/app/shortcut-sheet';
import { Kbd } from '@/components/ui/kbd';
import { Skeleton } from '@/components/ui/skeleton';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { PALETTE_ACTIONS } from '@/lib/shortcuts/registry';
import { Section } from '@/modules/bookings/components/bits';

export const metadata: Metadata = { title: 'Help' };

interface HowTo {
  title: string;
  steps: string[];
  links: { href: string; label: string }[];
}

// Short how-tos written from docs/guides/admin-guide.md and the shipped screens.
const HOW_TOS: HowTo[] = [
  {
    title: 'Set up the office in the first week',
    steps: [
      'Fill in the organisation profile: name, RERA agent number, GSTIN and offices. The website footer and documents read from it.',
      'Add one branch per office, then teams for sales, rentals, callers and front desk.',
      'Invite each person with a role. The role decides whether they see their own records, their team, their branch or everything.',
      'Set pipelines and lead routing, then connect portals and lead forms under Integrations.',
    ],
    links: [
      { href: '/app/settings/organisation', label: 'Organisation profile' },
      { href: '/app/settings/users', label: 'People' },
      { href: '/app/settings/routing', label: 'Lead routing' },
      { href: '/app/settings/integrations', label: 'Integrations' },
    ],
  },
  {
    title: 'Work a new lead',
    steps: [
      'Press C then L to add a lead, or let routing assign one from a portal or the website.',
      'Call from the lead (press C on the record) and pick an outcome so the next follow-up is set for you.',
      'Book a visit with V, and share matching listings on WhatsApp from the record.',
    ],
    links: [
      { href: '/app/leads', label: 'Leads' },
      { href: '/app/calling', label: 'Calling floor' },
      { href: '/app/visits', label: 'Visits' },
    ],
  },
  {
    title: 'Send messages the compliant way',
    steps: [
      'WhatsApp templates need Meta approval and SMS templates need a DLT id before they can go out live. Until then every send uses the mock.',
      'Opt-outs and DND are checked before each send, and promotional call lists stay locked until a 140-series caller ID is set.',
      'Listing descriptions are checked for discriminatory wording, and project listings need a MahaRERA number before publishing.',
    ],
    links: [
      { href: '/app/settings/templates', label: 'Message templates' },
      { href: '/app/settings/dispositions', label: 'Call outcomes' },
    ],
  },
  {
    title: 'Handle a privacy request',
    steps: [
      'Log the request under Privacy and confirm it is really the person, by replying from the number or email on file.',
      'For a copy of their data, download the file and send it to them. The download is audited.',
      'Erasure needs a second director to approve. Bookings, invoices and payments are kept because tax law needs them.',
    ],
    links: [{ href: '/app/settings/privacy', label: 'Privacy and consent' }],
  },
  {
    title: 'Keep the account safe',
    steps: [
      'Security and sessions shows who is signed in where; sign out a lost phone from there.',
      'Give each integration its own API key with only the scopes it needs, and revoke keys nobody uses.',
      'The audit log answers who changed what. Nobody can edit or delete it.',
    ],
    links: [
      { href: '/app/settings/security', label: 'Security and sessions' },
      { href: '/app/settings/api-keys', label: 'API keys' },
      { href: '/app/settings/audit', label: 'Audit log' },
    ],
  },
];

async function QuickActions() {
  const s = await requireSession();
  const actions = PALETTE_ACTIONS.filter((a) => a.id !== 'shortcuts' && (!a.perm || can(s, a.perm.module, a.perm.action)));
  if (actions.length === 0) return <p className="text-ui-sm text-fg-muted">Nothing to start from here with your role.</p>;
  return (
    <ul className="grid gap-2 sm:grid-cols-2" data-testid="help-actions">
      {actions.map((a) => (
        <li key={a.id}>
          <Link href={a.href} className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-ui hover:bg-canvas-alt">
            <span>{a.label}</span>
            {a.keys ? (
              <span className="flex gap-1">
                {a.keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Help"
        description={
          <>
            Short how-tos, quick actions and every keyboard shortcut. Press <Kbd>Ctrl/Cmd</Kbd> <Kbd>K</Kbd> anywhere to search
            for an action, or <Kbd>?</Kbd> to see shortcuts.
          </>
        }
        actions={
          <Link href="/app/settings" className="text-ui-sm underline">
            Open settings
          </Link>
        }
      />
      <div className="grid gap-6 px-4 pb-10 md:px-6">
        <Section title="How to" testId="help-howtos">
          <div className="grid gap-4 md:grid-cols-2">
            {HOW_TOS.map((h) => (
              <article key={h.title} className="rounded-md border border-border p-4" data-testid="help-howto">
                <h3 className="text-ui font-semibold">{h.title}</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-ui-sm text-fg-muted">
                  {h.steps.map((st) => (
                    <li key={st}>{st}</li>
                  ))}
                </ol>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-ui-sm">
                  {h.links.map((l) => (
                    <Link key={l.href} href={l.href} className="underline">
                      {l.label}
                    </Link>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </Section>
        <Section title="Start something">
          <Suspense fallback={<Skeleton className="h-24 w-full" />}>
            <QuickActions />
          </Suspense>
        </Section>
        <section id="shortcuts" data-testid="help-shortcuts" className="scroll-mt-20">
          <h2 className="mb-3 font-display text-h4 font-semibold">Keyboard shortcuts</h2>
          <ShortcutTable />
        </section>
      </div>
    </div>
  );
}
