// Plugs the routing rule engine into captureLead. capture.ts loads this module lazily the first time it assigns a
// lead (see resolveAssignHook there), so it works in Next route handlers, server actions and the worker alike,
// with no instrumentation step. Tests can still swap the hook with setAssignHook().
import 'server-only';
import { applyDecisionExtras, decideForLead } from '@/modules/routing/engine';
import type { AssignDecision, AssignHook } from './capture';

export const routingAssign: AssignHook = async ({ tx, orgId, leadId, listing, previousOwnerUserId }): Promise<AssignDecision> => {
  const r = await decideForLead(tx, orgId, leadId, { previousOwnerId: previousOwnerUserId });
  if (!r) return { userId: null, reason: 'fallback', note: 'Lead not found during routing', ruleId: null };

  // No rule picked anyone specific: prefer the listing's own agent over the generic fallback.
  if (r.decision.reason === 'fallback' && !r.decision.ruleId && listing?.agentUserId) {
    const agent = r.candidates.find((c) => c.id === listing.agentUserId);
    if (agent && agent.isActive && agent.availability === 'available') {
      r.decision = {
        ...r.decision,
        userId: agent.id,
        explanation: [...r.decision.explanation.filter((e) => !e.startsWith('No rule assigned')), `No rule matched: listing agent ${agent.name}.`],
      };
    }
  }
  await applyDecisionExtras(tx, orgId, leadId, r);
  const note = r.decision.explanation[r.decision.explanation.length - 1] ?? '';
  return { userId: r.decision.userId, reason: r.decision.reason, note, ruleId: r.decision.ruleId };
};
