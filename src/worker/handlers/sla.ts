// lead.sla: first-contact SLA ladder. Each job handles one level; it runs every step that is due, then schedules
// the next step. A lead that has been contacted, closed or reassigned past the ladder stops the chain.
import type { Job } from 'pg-boss';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { withOrg } from '@/db/client';
import { activities, assignmentLog, leads, roles, users } from '@/db/schema';
import type { QueuePayloads } from '@/lib/jobs/queues';
import { decideForLead, reassignLead, scheduleSla } from '@/modules/routing/engine';
import { loadCalendar, loadRules } from '@/modules/routing/queries';
import { DEFAULT_ESCALATION } from '@/modules/routing/service';
import { dueSteps, ladder, slaDueAt } from '@/modules/routing/sla';
import { notify } from '@/modules/tasks/notify';

const MAX_SLA_REASSIGNS = 2;

export async function leadSla(jobs: Job<QueuePayloads['lead.sla']>[]): Promise<void> {
  for (const job of jobs) await runSlaStep(job.data.orgId, job.data.leadId, job.data.level);
}

export async function runSlaStep(orgId: string, leadId: string, level: number, now: Date = new Date()): Promise<string[]> {
  return withOrg({ orgId }, async (tx) => {
    const done: string[] = [];
    const [lead] = await tx
      .select({ id: leads.id, code: leads.code, status: leads.status, ownerUserId: leads.ownerUserId, firstContactedAt: leads.firstContactedAt, slaDueAt: leads.slaDueAt, contactId: leads.contactId })
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);
    if (!lead || lead.firstContactedAt || !lead.slaDueAt || !['new', 'open'].includes(lead.status)) return done;
    if (lead.slaDueAt.getTime() > now.getTime() + 1000) {
      // The clock moved (reassigned or rescheduled): re-arm at the new due time.
      scheduleSla(orgId, leadId, lead.slaDueAt, level);
      return done;
    }

    const [lastLog] = await tx.select({ ruleId: assignmentLog.ruleId }).from(assignmentLog).where(eq(assignmentLog.leadId, leadId)).orderBy(desc(assignmentLog.createdAt)).limit(1);
    const rules = await loadRules(tx);
    const rule = lastLog?.ruleId ? rules.find((r) => r.id === lastLog.ruleId) : undefined;
    const steps = rule?.escalation?.length ? rule.escalation : DEFAULT_ESCALATION;
    const { cal, settings } = await loadCalendar(tx, orgId, now);
    const plan = ladder(cal, lead.slaDueAt, steps);
    const toRun = dueSteps(plan, level - 1, now);

    await tx.update(leads).set({ slaBreached: true }).where(eq(leads.id, leadId));
    let owner = lead.ownerUserId;
    for (const s of toRun) {
      if (s.action === 'notify_owner' && owner) {
        await notify(tx, { orgId, userId: owner, type: 'sla_breach', title: `Call ${lead.code} now`, body: 'First contact SLA has passed.', url: `/app/leads/${lead.code}`, entityType: 'lead', entityId: leadId, tone: 'warning', channels: ['in_app', 'push'] });
        done.push('notify_owner');
      } else if (s.action === 'notify_manager') {
        const managers = await managersFor(tx, owner, s.targetId);
        for (const m of managers) {
          await notify(tx, { orgId, userId: m, type: 'sla_breach', title: `${lead.code} not contacted`, body: 'The owner has not made first contact. It will be reassigned if nobody calls.', url: `/app/leads/${lead.code}`, entityType: 'lead', entityId: leadId, tone: 'warning' });
        }
        done.push('notify_manager');
      } else if (s.action === 'reassign') {
        const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(assignmentLog).where(and(eq(assignmentLog.leadId, leadId), eq(assignmentLog.reason, 'sla_escalation')));
        if (Number(n) >= MAX_SLA_REASSIGNS) {
          done.push('reassign_skipped_limit');
          continue;
        }
        const r = await decideForLead(tx, orgId, leadId, { now, exclude: owner ? [owner] : [] });
        const to = s.targetId ?? r?.decision.userId ?? null;
        if (to && to !== owner) {
          const due = slaDueAt(cal, now, r?.decision.slaMinutes ?? settings.slaMinutes);
          await reassignLead(tx, { orgId, leadId, toUserId: to, reason: 'sla_escalation', note: 'No first contact within the SLA', ruleId: r?.decision.ruleId ?? null, restartSla: { minutes: settings.slaMinutes, due } });
          owner = to;
          done.push('reassign');
        } else {
          done.push('reassign_no_candidate');
        }
      } else if (s.action === 'send_whatsapp') {
        // Mock adapter until M7: log and record on the timeline, never sends.
        console.log(`[whatsapp:mock] holding reply to lead ${lead.code}`);
        await tx.insert(activities).values({
          organisationId: orgId,
          type: 'whatsapp',
          subjectType: 'lead',
          subjectId: leadId,
          leadId,
          contactId: lead.contactId,
          title: 'Holding reply sent on WhatsApp (mock)',
          body: 'Thanks for your enquiry. Our agent will call you shortly.',
          meta: { mock: true, template: 'sla_holding_reply', direction: 'outbound' },
        });
        done.push('send_whatsapp');
      }
    }

    const maxDone = Math.max(level - 1, ...toRun.map((s) => s.step));
    const next = plan.find((s) => s.step > maxDone);
    // After a reassignment the new owner gets a fresh ladder from level 1 (scheduled by reassignLead).
    if (next && !done.includes('reassign')) scheduleSla(orgId, leadId, next.at, next.step);
    return done;
  });
}

async function managersFor(tx: Parameters<Parameters<typeof withOrg>[1]>[0], ownerId: string | null, targetId?: string): Promise<string[]> {
  if (targetId) return [targetId];
  if (ownerId) {
    const [o] = await tx.select({ managerId: users.managerId }).from(users).where(eq(users.id, ownerId)).limit(1);
    if (o?.managerId) return [o.managerId];
  }
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .innerJoin(roles, eq(roles.id, users.roleId))
    .where(and(inArray(roles.key, ['sales_manager', 'director']), eq(users.isActive, true)));
  return rows.map((r) => r.id);
}
