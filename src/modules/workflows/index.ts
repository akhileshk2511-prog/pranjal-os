// Public surface of workflows for other modules.
//   import { emitEvent } from '@/modules/workflows';
//   await emitEvent(tx, session.orgId, { type: 'stage_changed', leadId, data: { stageId, fromStageId } });
// Call it inside your org-scoped transaction; runs start after commit. The trigger config of each workflow is
// matched key by key against `data` (for example { stageId } on stage_changed, { visitId } on visit_completed).
export { emitEvent, enrollLeads, type WorkflowEvent } from './runner';
export { TRIGGERS, TRIGGER_LABEL, type WorkflowTrigger } from './graph';
