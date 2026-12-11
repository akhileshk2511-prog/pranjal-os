// After-commit hooks for stage changes. Scoring (C2), workflows (M11) and ads conversions (M11) register here.
export interface StageChangedEvent {
  orgId: string;
  leadId: string;
  pipelineId: string;
  fromStageId: string | null;
  toStageId: string;
  toStageKey: string;
  toCategory: 'open' | 'won' | 'lost';
  actorUserId: string | null;
  at: number;
}

type Hook = (e: StageChangedEvent) => Promise<void> | void;
const g = globalThis as unknown as { __stageHooks?: Hook[] };
const hooks: Hook[] = (g.__stageHooks ??= []);

/** Register once at module load. Hook errors are logged and never undo the move. */
export function onStageChanged(hook: Hook): void {
  if (!hooks.includes(hook)) hooks.push(hook);
}

export async function runStageHooks(e: StageChangedEvent): Promise<void> {
  await Promise.allSettled(
    hooks.map(async (h) => {
      try {
        await h(e);
      } catch (err) {
        console.error('[pipelines] stage hook failed', err);
      }
    }),
  );
}
