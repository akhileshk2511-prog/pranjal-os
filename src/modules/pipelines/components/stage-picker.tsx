'use client';
// Stage picker for the lead record and tables: a segmented path of stages, with Won and Lost at the end.
// Usage: <StagePicker lead={{ id, name, stageId, intent, ...fields }} pipeline={pipeline} lostReasons={...} microMarkets={...} owners={...} onChange={(stageId) => ...} />
import * as React from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import type { LostReasonDTO, PipelineDTO } from '../types';
import { useStageMove, type MovableLead } from './use-stage-move';

export function StagePicker({
  lead,
  pipeline,
  lostReasons,
  microMarkets = [],
  owners = [],
  onChange,
  variant = 'path',
}: {
  lead: MovableLead;
  pipeline: PipelineDTO;
  lostReasons: LostReasonDTO[];
  microMarkets?: { id: string; name: string }[];
  owners?: { id: string; name: string }[];
  onChange?: (stageId: string) => void;
  variant?: 'path' | 'menu';
}) {
  const [stageId, setStageId] = React.useState(lead.stageId);
  const [seenStage, setSeenStage] = React.useState(lead.stageId);
  if (seenStage !== lead.stageId) {
    setSeenStage(lead.stageId);
    setStageId(lead.stageId);
  }
  const stages = pipeline.stages.filter((s) => s.isActive);
  const { move, dialog } = useStageMove({
    stages,
    lostReasons,
    microMarkets,
    owners,
    dealType: pipeline.dealType,
    apply: (_id, p) => {
      setStageId(p.stageId);
      onChange?.(p.stageId);
    },
  });
  const current = stages.find((s) => s.id === stageId);
  const open = stages.filter((s) => s.category === 'open');
  const closed = stages.filter((s) => s.category !== 'open');
  const currentIdx = open.findIndex((s) => s.id === stageId);
  const doMove = (id: string) => {
    const to = stages.find((s) => s.id === id);
    if (to) move({ ...lead, stageId }, to);
  };

  if (variant === 'menu') {
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" data-testid="stage-picker">
              {current?.name ?? 'Stage'} <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {open.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => doMove(s.id)}>
                {s.id === stageId ? <Check aria-hidden /> : <span className="w-4" />} {s.name}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            {closed.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => doMove(s.id)} className={s.category === 'lost' ? 'text-danger-text' : 'text-success-text'}>
                {s.id === stageId ? <Check aria-hidden /> : <span className="w-4" />} {s.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {dialog}
      </>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="stage-picker">
      <ol className="flex min-w-0 flex-1 overflow-x-auto rounded-sm border border-border" aria-label={`Stage: ${current?.name ?? ''}`}>
        {open.map((s, i) => {
          const done = currentIdx >= 0 && i < currentIdx;
          const active = s.id === stageId;
          return (
            <li key={s.id} className="flex-1">
              <button
                type="button"
                onClick={() => doMove(s.id)}
                aria-current={active ? 'step' : undefined}
                title={`Move to ${s.name}`}
                className={cn(
                  'h-9 w-full min-w-24 truncate border-r border-border px-2 text-caption font-medium transition-colors duration-(--duration-micro) last:border-r-0 max-md:h-11',
                  active && 'bg-primary text-primary-fg',
                  done && 'bg-brand-50 text-brand-700 dark:bg-surface-raised dark:text-fg',
                  !active && !done && 'hover:bg-neutral-50 dark:hover:bg-surface-raised',
                )}
              >
                {s.name}
              </button>
            </li>
          );
        })}
      </ol>
      {closed.map((s) => (
        <Button
          key={s.id}
          size="sm"
          variant={s.id === stageId ? (s.category === 'won' ? 'primary' : 'danger') : 'secondary'}
          onClick={() => doMove(s.id)}
          data-testid={`stage-${s.category}`}
        >
          {s.name}
        </Button>
      ))}
      {dialog}
    </div>
  );
}
