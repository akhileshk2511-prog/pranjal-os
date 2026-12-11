'use client';
// Stage moves with optimistic UI, the "this stage needs" dialog and a 6 s Undo toast.
// Shared by the board, the StagePicker on the lead record and the leads table.
import * as React from 'react';
import { toast } from 'sonner';
import { changeStage } from '../actions';
import { missingFields, type LeadFieldSnapshot, type RequiredFieldKey } from '../fields';
import type { StageFieldsPatch } from '../schema';
import type { LostReasonDTO, StageDTO } from '../types';
import { StageMoveDialog, type StageMoveAnswer, type StageMoveRequest } from './stage-move-dialog';

export const UNDO_MS = 6000;

export interface MovableLead extends LeadFieldSnapshot {
  id: string;
  name: string;
  stageId: string;
  version?: number;
}

export interface StageMoveOptions {
  stages: StageDTO[];
  lostReasons: LostReasonDTO[];
  microMarkets: { id: string; name: string }[];
  owners: { id: string; name: string }[];
  dealType?: string;
  /** Optimistic patch. Called again with the previous values on failure or undo. */
  apply: (leadId: string, patch: { stageId: string; fields?: StageFieldsPatch; version?: number }) => void;
  onMoved?: (leadId: string, toStageId: string) => void;
}

function patchSnapshot(l: LeadFieldSnapshot, f: StageFieldsPatch): LeadFieldSnapshot {
  return {
    ...l,
    ...f,
    customFields: {
      ...(l.customFields ?? {}),
      ...(f.tokenAmountPaise != null ? { tokenAmountPaise: f.tokenAmountPaise } : {}),
      ...(f.dealValuePaise != null ? { dealValuePaise: f.dealValuePaise } : {}),
    },
  };
}

export function useStageMove(opts: StageMoveOptions) {
  const ref = React.useRef(opts);
  React.useEffect(() => {
    ref.current = opts;
  });
  const [pending, setPending] = React.useState<{ req: StageMoveRequest; lead: MovableLead; to: StageDTO } | null>(null);

  const run = React.useCallback(async (lead: MovableLead, to: StageDTO, answer?: StageMoveAnswer) => {
    const { stages, apply, onMoved } = ref.current;
    const from = stages.find((s) => s.id === lead.stageId);
    apply(lead.id, { stageId: to.id, ...(answer?.fields ? { fields: answer.fields } : {}) });
    const res = await changeStage({
      leadId: lead.id,
      toStageId: to.id,
      ...(answer?.lostReasonId ? { lostReasonId: answer.lostReasonId } : {}),
      ...(answer?.note ? { note: answer.note } : {}),
      ...(answer?.fields && Object.keys(answer.fields).length ? { fields: answer.fields } : {}),
      ...(lead.version ? { expectedVersion: lead.version } : {}),
    });
    if (!res.ok) {
      apply(lead.id, { stageId: lead.stageId });
      const missing = res.fieldErrors?.missing as RequiredFieldKey[] | undefined;
      if (missing?.length) {
        setPending({ lead, to, req: { leadName: lead.name, stageName: to.name, intent: lead.intent, missing, needsLostReason: to.category === 'lost', ...(ref.current.dealType ? { dealType: ref.current.dealType } : {}) } });
      } else toast.error(res.error);
      return;
    }
    apply(lead.id, { stageId: to.id, version: res.data.version });
    onMoved?.(lead.id, to.id);
    if (!res.data.changed) return;
    toast(`${lead.name} moved to ${to.name}`, {
      duration: UNDO_MS,
      action: from
        ? {
            label: 'Undo',
            onClick: async () => {
              apply(lead.id, { stageId: from.id });
              const undo = await changeStage({ leadId: lead.id, toStageId: from.id, undo: true });
              if (!undo.ok) {
                apply(lead.id, { stageId: to.id });
                toast.error(undo.error);
              } else {
                apply(lead.id, { stageId: from.id, version: undo.data.version });
                toast.success(`${lead.name} back in ${from.name}`);
              }
            },
          }
        : undefined,
    });
  }, []);

  const move = React.useCallback(
    (lead: MovableLead, to: StageDTO) => {
      if (lead.stageId === to.id) return;
      const missing = missingFields(to.requiredFields, lead).map((m) => m.key);
      const needsLost = to.category === 'lost';
      if (missing.length || needsLost) {
        setPending({ lead, to, req: { leadName: lead.name, stageName: to.name, intent: lead.intent, missing, needsLostReason: needsLost, ...(ref.current.dealType ? { dealType: ref.current.dealType } : {}) } });
        return;
      }
      void run(lead, to);
    },
    [run],
  );

  const dialog = (
    <StageMoveDialog
      request={pending?.req ?? null}
      lostReasons={opts.lostReasons}
      microMarkets={opts.microMarkets}
      owners={opts.owners}
      onCancel={() => setPending(null)}
      onSubmit={(a) => {
        const p = pending;
        setPending(null);
        if (p) void run({ ...p.lead, ...patchSnapshot(p.lead, a.fields) }, p.to, a);
      }}
    />
  );

  return { move, dialog };
}
