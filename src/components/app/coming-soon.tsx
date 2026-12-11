import Link from 'next/link';
import { EmptyState } from '@/components/brand/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { findNavItem } from './nav-config';
import { PageHeader } from './page-header';

/** Placeholder for nav routes whose module has not shipped yet. */
export function ComingSoon({ href, title, milestone }: { href: string; title?: string; milestone?: string }) {
  const item = findNavItem(href);
  const name = title ?? item?.label ?? 'This section';
  const m = milestone ?? item?.milestone ?? 'a later milestone';
  return (
    <>
      <PageHeader title={name} actions={<Badge variant="brand">Arrives in {m}</Badge>} />
      <EmptyState
        title={`${name} is coming in ${m}`}
        description="The navigation, shortcuts and permissions for this section are already wired. The screen itself ships with its milestone in the build plan."
        action={
          <Button asChild variant="secondary">
            <Link href="/app">Back to My day</Link>
          </Button>
        }
      />
    </>
  );
}
