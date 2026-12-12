'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { makeMyBriefing } from '../actions';

export function MakeBriefingButton({ label = 'Make my briefing' }: { label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={pending}
      data-testid="briefing-make"
      onClick={() =>
        start(async () => {
          const r = await makeMyBriefing({});
          if (!r.ok) toast.error(r.error);
          else router.refresh();
        })
      }
    >
      {pending ? 'Making it' : label}
    </Button>
  );
}
