'use client';
// The live calling session: preview and power dialer on one screen, driven by the pure reducer in ../machine.
// Keyboard: Space call or hang up, 1 to 9 outcome, Enter save, B then 1 to 4 callback, N next, S skip,
// Esc pause or resume, / search objections. Every action updates the screen first and persists in the background.
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Pause, Phone, PhoneOff, Play, SkipForward, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { hasModifier, isTypingTarget } from '@/lib/shortcuts/is-typing';
import { useRealtime } from '@/lib/realtime/client';
import { cn } from '@/lib/utils';
import { StagePicker } from '@/modules/pipelines/components/stage-picker';
import type { LostReasonDTO, PipelineDTO } from '@/modules/pipelines/types';
import { formatDuration } from '@/modules/calling-kpis/service';
import { CALL_UPDATED_EVENT, type CallUpdate } from '@/modules/calls/events';
import { claimNextItem, hangUpCall, placeCall, releaseLocks, reportCallState, saveOutcome, skipItem } from '../actions';
import { defaultDispositionKey } from '../dispositions';
import { DIALER_KEYS } from '../keys';
import { connectRate, dialerReducer, initialDialerState, progressLabel, type CallEndStatus, type DialerMode } from '../machine';
import { CALLBACK_PRESETS, callbackAt } from '../retry';
import { CALL_STATE_EVENT, type CallStateEvent, type ClaimResult, type DialerLead, type SessionSetup } from '../types';
import { LeadContext, type QuickEdits } from './lead-context';
import { emptyOutcome, OutcomeForm, type OutcomeDraft } from './outcome-form';
import { ScriptPanel } from './script-panel';

const END_LABEL: Record<CallEndStatus, string> = {
  completed: 'Call ended',
  no_answer: 'No answer',
  busy: 'Busy',
  failed: 'Could not connect',
  missed: 'Missed',
  cancelled: 'Cancelled',
};

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tabular-nums">{formatDuration(Math.max(0, Math.floor((now - since) / 1000)))}</span>;
}

export function DialerSession({
  setup,
  userId,
  pipelines,
  lostReasons,
  initialMode,
}: {
  setup: SessionSetup;
  userId: string;
  pipelines: PipelineDTO[];
  lostReasons: LostReasonDTO[];
  initialMode?: DialerMode;
}) {
  const router = useRouter();
  const queueId = setup.queue.id;
  const [s, dispatch] = React.useReducer(dialerReducer, undefined, () => initialDialerState(initialMode ?? setup.queue.mode, 3));
  const [lead, setLead] = React.useState<DialerLead | null>(null);
  const [draft, setDraft] = React.useState<OutcomeDraft>(emptyOutcome);
  const [quick, setQuick] = React.useState<QuickEdits>({});
  const [callbackArmed, setCallbackArmed] = React.useState(false);
  const [answeredAt, setAnsweredAt] = React.useState<number | null>(null);
  const [ending, setEnding] = React.useState(false);
  const searchRef = React.useRef<HTMLInputElement | null>(null);
  const stateRef = React.useRef(s);
  React.useLayoutEffect(() => {
    stateRef.current = s;
  });
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const prefetch = React.useRef<{ exclude: string; promise: Promise<ClaimResult | null> } | null>(null);
  const inflight = React.useRef<Set<Promise<unknown>>>(new Set());
  const dialing = React.useRef(false);
  const recent = React.useRef<string[]>([]);
  const remember = (id: string) => {
    recent.current = [id, ...recent.current.filter((x) => x !== id)].slice(0, 9);
  };
  const [wrapUp, setWrapUp] = React.useState(s.wrapUpSeconds);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const claim = React.useCallback(
    async (exclude: string[]): Promise<ClaimResult | null> => {
      const r = await claimNextItem({ queueId, exclude });
      if (!r.ok) {
        toast.error(r.error);
        return null;
      }
      return r.data;
    },
    [queueId],
  );

  // loading: take the prefetched lead if there is one, otherwise claim now.
  React.useEffect(() => {
    if (s.phase !== 'loading') return;
    let cancelled = false;
    const p = prefetch.current?.promise ?? claim(recent.current);
    prefetch.current ??= { exclude: '', promise: p };
    void p.then((r) => {
      if (cancelled) return;
      prefetch.current = null;
      if (!r) {
        dispatch({ type: 'LOADED', item: null });
        return;
      }
      setLead(r.item);
      setDraft(emptyOutcome);
      setQuick({});
      setAnsweredAt(null);
      setEnding(false);
      const done = Math.max(r.done, stateRef.current.stats.done);
      dispatch({
        type: 'LOADED',
        item: r.item ? { itemId: r.item.itemId, leadId: r.item.leadId, contactId: r.item.contactId, name: r.item.name, attempts: r.item.attempts } : null,
        total: r.total,
        done: Math.min(done, r.total),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [s.phase, claim]);

  const hangup = React.useCallback(
    (status: CallEndStatus, talkSeconds?: number) => {
      clearTimers();
      // Preselect the obvious outcome (No answer, Busy...) so a not-connected call is one keypress.
      const key = defaultDispositionKey(status, stateRef.current.answered);
      const d = key ? setup.dispositions.find((x) => x.key === key) : null;
      if (d) setDraft((cur) => (cur.dispositionId ? cur : { ...cur, dispositionId: d.id }));
      dispatch({ type: 'HANGUP', status, talkSeconds });
    },
    [setup.dispositions],
  );

  // dialing: place the call; with mock telephony follow the scripted timing.
  React.useEffect(() => {
    if (s.phase !== 'dialing' || s.callId || !s.item || dialing.current) return;
    if (!setup.queue.callingHoursOk) {
      dispatch({ type: 'DIAL_FAILED', error: 'Outside calling hours for this list' });
      return;
    }
    dialing.current = true;
    const itemId = s.item.itemId;
    void placeCall({ itemId }).then((r) => {
      dialing.current = false;
      if (!r.ok) {
        dispatch({ type: 'DIAL_FAILED', error: r.error });
        toast.error(r.error);
        return;
      }
      const { callId, simulated } = r.data;
      dispatch({ type: 'DIAL_STARTED', callId });
      for (const step of simulated ?? []) {
        timers.current.push(
          setTimeout(() => {
            if (stateRef.current.callId !== callId) return;
            if (step.type === 'ringing') {
              dispatch({ type: 'RINGING' });
              void reportCallState({ callId, state: 'ringing' });
            } else if (step.type === 'answered') {
              setAnsweredAt(Date.now());
              dispatch({ type: 'ANSWERED' });
              void reportCallState({ callId, state: 'in_progress' });
            } else {
              hangup(step.status ?? 'completed', step.talkSeconds);
            }
          }, step.afterMs),
        );
      }
    });
  }, [s.phase, s.callId, s.item, setup.queue.callingHoursOk, hangup]);

  // Telephony webhooks (processed by the calls module) push call state on the user topic: `call.updated`.
  // `call.state` is accepted too for providers that publish the slimmer shape.
  useRealtime(`user:${userId}`, (e) => {
    if (e.event !== CALL_UPDATED_EVENT && e.event !== CALL_STATE_EVENT) return;
    const d = e.data as CallStateEvent | CallUpdate;
    if (d.callId !== stateRef.current.callId) return;
    if (d.status === 'queued') return;
    if (d.status === 'ringing') dispatch({ type: 'RINGING' });
    else if (d.status === 'in_progress') {
      setAnsweredAt((a) => a ?? Date.now());
      dispatch({ type: 'ANSWERED' });
    } else hangup(d.status, d.talkSeconds ?? undefined);
  });

  // outcome: preselect the obvious disposition, and claim the next lead in the background.
  React.useEffect(() => {
    if (s.phase !== 'outcome' || !s.item) return;
    const exclude = s.item.itemId;
    remember(exclude);
    if (!prefetch.current) prefetch.current = { exclude, promise: claim(recent.current) };
  }, [s.phase, s.item, claim]);

  // wrap_up countdown (power mode).
  React.useEffect(() => {
    if (s.phase !== 'wrap_up') return;
    const t = setInterval(() => dispatch({ type: 'TICK' }), 1000);
    return () => clearInterval(t);
  }, [s.phase]);

  // Release locks when leaving the screen.
  React.useEffect(() => {
    const release = () => void releaseLocks({ queueId });
    window.addEventListener('pagehide', release);
    return () => {
      window.removeEventListener('pagehide', release);
      clearTimers();
      release();
    };
  }, [queueId]);

  const start = (mode: DialerMode) => dispatch({ type: 'START', mode, wrapUpSeconds: wrapUp, total: setup.total, done: setup.done });

  const callOrHangup = () => {
    const cur = stateRef.current;
    if (cur.phase === 'previewing') dispatch({ type: 'CALL' });
    else if (cur.phase === 'dialing' || cur.phase === 'ringing' || cur.phase === 'in_call') {
      setEnding(true);
      if (cur.callId) void hangUpCall({ callId: cur.callId });
      const talk = cur.phase === 'in_call' && answeredAt ? Math.max(1, Math.round((Date.now() - answeredAt) / 1000)) : 0;
      hangup(cur.phase === 'in_call' ? 'completed' : 'cancelled', talk);
    }
  };

  const save = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'outcome' || !cur.item || !draft.dispositionId) return;
    const d = setup.dispositions.find((x) => x.id === draft.dispositionId);
    if (d?.category === 'callback' && !draft.followUpAt) {
      toast.warning('Pick a callback time: B then 1 to 4');
      return;
    }
    const payload = {
      callId: cur.callId,
      itemId: cur.item.itemId,
      dispositionId: draft.dispositionId,
      nextStep: draft.nextStep || null,
      followUpAt: draft.followUpAt,
      notes: draft.notes || null,
      quick,
      observed: { status: cur.lastEnd ?? 'completed', answered: cur.answered, talkSeconds: cur.talkSeconds },
    };
    // Optimistic: move on now, persist in the background.
    dispatch({ type: 'OUTCOME_SAVED', ended: true });
    setCallbackArmed(false);
    const p = saveOutcome(payload).then((r) => {
      if (!r.ok) toast.error(`Outcome not saved for ${cur.item?.name ?? 'lead'}: ${r.error}`);
      else if (r.data.taskId) toast.success('Callback added to your tasks');
    });
    inflight.current.add(p);
    void p.finally(() => inflight.current.delete(p));
  };

  const skip = () => {
    const cur = stateRef.current;
    if (cur.phase !== 'previewing' || !cur.item) return;
    remember(cur.item.itemId);
    void skipItem({ itemId: cur.item.itemId });
    dispatch({ type: 'SKIP' });
  };

  const stop = async () => {
    clearTimers();
    dispatch({ type: 'STOP' });
    await Promise.allSettled([...inflight.current]);
    await releaseLocks({ queueId });
    router.push('/app/calls');
  };

  // Keyboard-first controls.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hasModifier(e)) return;
      const cur = stateRef.current;
      const typing = isTypingTarget(e.target);
      if (e.key === 'Escape') {
        if (typing) {
          (e.target as HTMLElement).blur();
          return;
        }
        e.preventDefault();
        if (cur.phase === 'idle' || cur.phase === 'done') return;
        dispatch({ type: cur.phase === 'paused' || cur.pausedFrom ? 'RESUME' : 'PAUSE' });
        return;
      }
      if (typing) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (cur.phase === 'idle') start(cur.mode);
        else callOrHangup();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      const k = e.key.toLowerCase();
      if (cur.phase === 'outcome') {
        if (callbackArmed && /^[1-4]$/.test(e.key)) {
          e.preventDefault();
          const p = CALLBACK_PRESETS.find((x) => x.hotkey === e.key)!;
          const cb = setup.dispositions.find((x) => x.category === 'callback');
          setDraft((dr) => ({ ...dr, followUpAt: callbackAt(p.key, new Date()).toISOString(), dispositionId: dr.dispositionId && setup.dispositions.find((x) => x.id === dr.dispositionId)?.category !== 'not_connected' ? dr.dispositionId : cb?.id ?? dr.dispositionId }));
          setCallbackArmed(false);
          return;
        }
        if (/^[1-9]$/.test(e.key)) {
          const d = setup.dispositions.find((x) => x.hotkey === e.key);
          if (d) {
            e.preventDefault();
            setDraft((dr) => ({ ...dr, dispositionId: d.id }));
          }
          return;
        }
        if (k === 'b') {
          e.preventDefault();
          setCallbackArmed((a) => !a);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
          return;
        }
      }
      if (k === 'n' && cur.phase === 'wrap_up') {
        e.preventDefault();
        dispatch({ type: 'NEXT' });
      } else if (k === 's' && cur.phase === 'previewing') {
        e.preventDefault();
        skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const pipeline = lead?.pipelineId ? pipelines.find((p) => p.id === lead.pipelineId) : undefined;
  const pct = s.stats.total ? Math.round((s.stats.done / s.stats.total) * 100) : 0;
  const live = s.phase === 'dialing' || s.phase === 'ringing' || s.phase === 'in_call';

  return (
    <div className="flex flex-col gap-4 px-4 pb-8 md:px-6" data-phase={s.phase} data-testid="dialer">
      {/* Session bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-3">
        <div className="flex rounded-sm border border-border p-0.5 text-ui" role="radiogroup" aria-label="Dialer mode">
          {(['preview', 'power'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={s.mode === m}
              onClick={() => dispatch({ type: 'SET_MODE', mode: m })}
              className={cn('rounded-xs px-3 py-1 capitalize', s.mode === m ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}
            >
              {m}
            </button>
          ))}
        </div>
        {s.mode === 'power' ? (
          <label className="flex items-center gap-2 text-ui text-fg-muted">
            Wrap-up
            <select
              value={s.phase === 'idle' ? wrapUp : s.wrapUpSeconds}
              onChange={(e) => setWrapUp(Number(e.target.value))}
              disabled={s.phase !== 'idle'}
              className="h-8 rounded-sm border border-border bg-surface px-1 text-fg"
              aria-label="Wrap-up seconds"
            >
              {[0, 3, 5, 10, 15, 30].map((v) => (
                <option key={v} value={v}>
                  {v} s
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex min-w-40 flex-1 items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-surface-raised" role="progressbar" aria-valuemin={0} aria-valuemax={s.stats.total} aria-valuenow={s.stats.done} aria-label="Queue progress">
            <div className="h-full bg-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-ui font-semibold tabular-nums" data-testid="dialer-progress">
            {progressLabel(s.stats)}
          </span>
        </div>
        <dl className="flex gap-4 text-ui">
          <div>
            <dt className="text-caption text-fg-muted">Dials</dt>
            <dd className="tabular-nums" data-testid="stat-dials">{s.stats.dials}</dd>
          </div>
          <div>
            <dt className="text-caption text-fg-muted">Connects</dt>
            <dd className="tabular-nums">
              {s.stats.connects} <span className="text-fg-muted">({connectRate(s.stats)}%)</span>
            </dd>
          </div>
          <div>
            <dt className="text-caption text-fg-muted">Talk</dt>
            <dd className="tabular-nums">{formatDuration(s.stats.talkSeconds)}</dd>
          </div>
        </dl>
        <div className="flex gap-2">
          {s.phase !== 'idle' && s.phase !== 'done' ? (
            <Button variant="secondary" size="sm" onClick={() => dispatch({ type: s.phase === 'paused' || s.pausedFrom ? 'RESUME' : 'PAUSE' })}>
              {s.phase === 'paused' || s.pausedFrom ? <Play className="size-4" /> : <Pause className="size-4" />}
              {s.phase === 'paused' ? 'Resume' : s.pausedFrom ? 'Pausing after this' : 'Pause'} <Kbd>Esc</Kbd>
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => void stop()}>
            <Square className="size-4" /> End session
          </Button>
        </div>
      </div>

      {!setup.queue.callingHoursOk ? (
        <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-ui text-warning-text">
          This is a cold (promotional) list and it is outside its calling hours. TRAI allows these calls only within the queue&apos;s window.
        </p>
      ) : null}

      {s.phase === 'idle' ? (
        <div className="flex flex-col items-center gap-4 rounded-md border border-border bg-surface p-10 text-center">
          <h2 className="text-h3 font-semibold">{setup.queue.name}</h2>
          <p className="text-ui text-fg-muted">
            {setup.done}/{setup.total} worked. {s.mode === 'power' ? 'Power mode dials the next lead after each outcome.' : 'Preview mode shows each lead and waits for you to call or skip.'}
          </p>
          <Button size="lg" onClick={() => start(s.mode)} data-testid="start-session">
            <Play className="size-4" /> Start {s.mode} session <Kbd>Space</Kbd>
          </Button>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-left text-ui text-fg-muted sm:grid-cols-4">
            {DIALER_KEYS.map((k) => (
              <li key={k.key}>
                <Kbd>{k.key}</Kbd> {k.label}
              </li>
            ))}
          </ul>
        </div>
      ) : s.phase === 'done' ? (
        <div className="flex flex-col items-center gap-3 rounded-md border border-border bg-surface p-10 text-center" data-testid="session-done">
          <h2 className="text-h3 font-semibold">Queue complete</h2>
          <p className="text-ui">
            <span className="font-semibold tabular-nums" data-testid="done-progress">{progressLabel(s.stats)}</span> worked. {s.stats.dials} dials, {s.stats.connects} connects, {formatDuration(s.stats.talkSeconds)} talk time.
          </p>
          <div className="flex gap-2">
            <Button asChild variant="secondary">
              <Link href="/app/tasks">Open my callbacks</Link>
            </Button>
            <Button onClick={() => void stop()}>Back to the floor</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(360px,1.4fr)_minmax(260px,1fr)]">
          <div>{lead ? <LeadContext key={lead.itemId} lead={lead} quick={quick} onQuick={setQuick} quickKeys={setup.script?.quickFields ?? []} /> : <div className="h-64 animate-pulse rounded-md bg-neutral-50 dark:bg-surface-raised" />}</div>

          <div className="flex flex-col gap-4">
            <section aria-live="polite" className={cn('flex flex-col items-center gap-3 rounded-md border p-6 text-center', live ? 'border-primary bg-primary/5' : 'border-border bg-surface')}>
              <p className="text-caption uppercase tracking-wide text-fg-muted" data-testid="call-status">
                {s.phase === 'loading' && 'Loading next lead'}
                {s.phase === 'previewing' && 'Ready'}
                {s.phase === 'dialing' && 'Dialling'}
                {s.phase === 'ringing' && 'Ringing'}
                {s.phase === 'in_call' && 'On call'}
                {s.phase === 'outcome' && (s.lastEnd ? END_LABEL[s.lastEnd] : 'Call ended')}
                {s.phase === 'wrap_up' && 'Next call in'}
                {s.phase === 'paused' && 'Paused'}
              </p>
              {s.phase === 'in_call' && answeredAt ? (
                <p className="text-h1 font-semibold">
                  <Elapsed since={answeredAt} />
                </p>
              ) : null}
              {s.phase === 'wrap_up' ? (
                <p className="text-h1 font-semibold tabular-nums" data-testid="wrap-countdown">
                  {s.wrapRemaining}s
                </p>
              ) : null}
              {s.error ? <p className="text-ui text-danger-text">{s.error}</p> : null}
              <div className="flex flex-wrap justify-center gap-2">
                {s.phase === 'previewing' ? (
                  <>
                    <Button size="lg" onClick={callOrHangup} data-testid="call-button">
                      <Phone className="size-4" /> Call <Kbd>Space</Kbd>
                    </Button>
                    <Button size="lg" variant="secondary" onClick={skip}>
                      <SkipForward className="size-4" /> Skip <Kbd>S</Kbd>
                    </Button>
                  </>
                ) : null}
                {live ? (
                  <Button size="lg" variant="danger" onClick={callOrHangup} disabled={ending}>
                    <PhoneOff className="size-4" /> {ending ? 'Ending' : 'Hang up'} <Kbd>Space</Kbd>
                  </Button>
                ) : null}
                {s.phase === 'wrap_up' ? (
                  <Button size="lg" onClick={() => dispatch({ type: 'NEXT' })}>
                    Next now <Kbd>N</Kbd>
                  </Button>
                ) : null}
                {s.phase === 'paused' ? (
                  <Button size="lg" onClick={() => dispatch({ type: 'RESUME' })}>
                    <Play className="size-4" /> Resume <Kbd>Esc</Kbd>
                  </Button>
                ) : null}
              </div>
            </section>

            {s.phase === 'outcome' ? (
              <OutcomeForm
                dispositions={setup.dispositions}
                draft={draft}
                onChange={setDraft}
                callbackArmed={callbackArmed}
                onSave={save}
                saving={false}
                endLabel={s.answered ? `Talked ${formatDuration(s.talkSeconds)}` : s.lastEnd ? END_LABEL[s.lastEnd] : ''}
                stagePicker={
                  lead?.leadId && lead.stageId && pipeline ? (
                    <StagePicker
                      variant="menu"
                      lead={{ id: lead.leadId, name: lead.name, stageId: lead.stageId, version: lead.version, intent: lead.intent ?? 'buy', bhkMin: lead.bhkMin, bhkMax: lead.bhkMax, budgetMaxPaise: lead.budgetMaxPaise, rentMaxPaise: lead.rentMaxPaise }}
                      pipeline={pipeline}
                      lostReasons={lostReasons}
                      onChange={(stageId) => setLead((l) => (l ? { ...l, stageId, stageName: pipeline.stages.find((x) => x.id === stageId)?.name ?? l.stageName } : l))}
                    />
                  ) : null
                }
              />
            ) : null}
          </div>

          <ScriptPanel setup={setup} lead={lead} searchRef={searchRef} />
        </div>
      )}
    </div>
  );
}
