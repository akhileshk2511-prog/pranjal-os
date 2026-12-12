// Input schemas for workflow actions.
import { z } from 'zod';
import { TRIGGERS } from './graph';

const nodeSchema = z.object({
  id: z.string().min(1).max(40).regex(/^[A-Za-z0-9_-]+$/),
  kind: z.enum(['trigger', 'wait', 'condition', 'branch', 'action', 'ai']),
  config: z.record(z.string(), z.unknown()),
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
});
const edgeSchema = z.object({ from: z.string().max(40), to: z.string().max(40), label: z.enum(['yes', 'no', 'a', 'b']).optional() });

export const graphSchema = z.object({ nodes: z.array(nodeSchema).min(1).max(60), edges: z.array(edgeSchema).max(120) });

export const createWorkflowInput = z.object({ name: z.string().trim().min(3, 'Name it in at least 3 letters').max(80), trigger: z.enum(TRIGGERS) });

export const saveWorkflowInput = z.object({
  id: z.uuid(),
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(400).optional(),
  graph: graphSchema,
  triggerConfig: z.object({ stageId: z.uuid().optional(), segmentId: z.uuid().optional() }).default({}),
  allowAutoSend: z.boolean(),
  perContactPerDay: z.number().int().min(1).max(10).default(1),
});

export const statusInput = z.object({ id: z.uuid(), status: z.enum(['active', 'paused', 'draft', 'archived']) });

export const enrollInput = z.union([
  z.object({ workflowId: z.uuid(), leadCode: z.string().trim().min(2).max(20) }),
  z.object({ workflowId: z.uuid(), segmentId: z.uuid() }),
]);
