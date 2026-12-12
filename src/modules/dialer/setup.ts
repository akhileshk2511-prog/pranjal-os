// Loads everything a calling session needs in one transaction, so the call screen renders complete.
import 'server-only';
import { withOrg } from '@/db/client';
import type { Session } from '@/lib/auth';
import { listLostReasons, listPipelines } from '@/modules/pipelines/queries';
import type { LostReasonDTO, PipelineDTO } from '@/modules/pipelines/types';
import { scriptForQueue } from '@/modules/scripts/queries';
import { ensureDispositions, listDispositions, myQueues, queueCounts, queueHeader } from './queries';
import type { QueueCard, SessionSetup } from './types';

export interface SessionData {
  setup: SessionSetup;
  pipelines: PipelineDTO[];
  lostReasons: LostReasonDTO[];
}

export async function loadSession(session: Session, queueId: string): Promise<SessionData | null> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    const q = await queueHeader(tx, queueId);
    if (!q) return null;
    await ensureDispositions(tx, session.orgId);
    const [dispositions, script, counts, pipelines, lostReasons] = await Promise.all([
      listDispositions(tx),
      scriptForQueue(tx, queueId),
      queueCounts(tx, queueId),
      listPipelines(tx),
      listLostReasons(tx),
    ]);
    return {
      setup: {
        queue: { id: q.id, name: q.name, mode: q.mode, listKind: q.listKind, callingHoursOk: q.callingHoursOk },
        dispositions,
        script: script ? { name: script.name, version: script.version, ...script.content } : null,
        callerFirstName: session.fullName.split(' ')[0] ?? session.fullName,
        orgName: session.orgName,
        ...counts,
      },
      pipelines,
      lostReasons,
    };
  });
}

export async function loadFloorHome(session: Session): Promise<QueueCard[]> {
  return withOrg({ orgId: session.orgId, userId: session.userId }, async (tx) => {
    await ensureDispositions(tx, session.orgId);
    return myQueues(tx, session.userId);
  });
}
