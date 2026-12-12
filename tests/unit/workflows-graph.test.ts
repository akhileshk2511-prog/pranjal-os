import { describe, expect, it } from 'vitest';
import {
  branchSide, describeNode, evaluateCondition, nextNodeId, newGraph, triggerMatches, validateGraph, waitSeconds, type WorkflowGraph,
} from '@/modules/workflows/graph';

const g = (nodes: WorkflowGraph['nodes'], edges: WorkflowGraph['edges']): WorkflowGraph => ({ nodes, edges });
const at = { x: 0, y: 0 };
const T = { id: 'trigger', kind: 'trigger' as const, config: { event: 'lead_created' }, position: at };

describe('workflow graph rules', () => {
  it('a new graph has only its trigger and cannot run until something follows it', () => {
    const fresh = newGraph('lead_created');
    expect(fresh.nodes).toHaveLength(1);
    expect(validateGraph(fresh).map((i) => i.message)).toContain('Connect the trigger to a first step');
  });

  it('accepts a trigger, wait, condition and two actions', () => {
    const ok = g(
      [
        T,
        { id: 'w', kind: 'wait', config: { amount: 1, unit: 'days' }, position: at },
        { id: 'c', kind: 'condition', config: { field: 'lead.status', op: 'eq', value: 'new' }, position: at },
        { id: 'a1', kind: 'action', config: { type: 'create_task', title: 'Call', taskType: 'callback', dueInHours: 1, assignTo: 'owner' }, position: at },
        { id: 'a2', kind: 'action', config: { type: 'update_field', field: 'temperature', value: 'warm' }, position: at },
      ],
      [{ from: 'trigger', to: 'w' }, { from: 'w', to: 'c' }, { from: 'c', to: 'a1', label: 'yes' }, { from: 'c', to: 'a2', label: 'no' }],
    );
    expect(validateGraph(ok)).toEqual([]);
    expect(nextNodeId(ok, 'c', 'yes')).toBe('a1');
    expect(nextNodeId(ok, 'c', 'no')).toBe('a2');
    expect(nextNodeId(ok, 'a1')).toBeNull();
  });

  it('flags loops without a wait, unlinked steps, bad webhooks and unset actions', () => {
    const bad = g(
      [
        T,
        { id: 'a', kind: 'action', config: { type: 'webhook', url: 'http://plain.example.com' }, position: at },
        { id: 'b', kind: 'action', config: { type: 'update_field', field: 'temperature', value: 'hot' }, position: at },
        { id: 'z', kind: 'action', config: {}, position: at },
      ],
      [{ from: 'trigger', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'a' }],
    );
    const msgs = validateGraph(bad).map((i) => i.message);
    expect(msgs).toContain('A loop needs a wait step in it');
    expect(msgs).toContain('Webhook URLs must start with https://');
    expect(msgs).toContain('This step is not connected to the trigger');
    expect(msgs).toContain('Pick what this action does');
  });

  it('a loop through a wait is allowed', () => {
    const loop = g(
      [T, { id: 'w', kind: 'wait', config: { amount: 2, unit: 'hours' }, position: at }, { id: 'c', kind: 'condition', config: { field: 'lead.status', op: 'eq', value: 'new' }, position: at }],
      [{ from: 'trigger', to: 'w' }, { from: 'w', to: 'c' }, { from: 'c', to: 'w', label: 'yes' }],
    );
    expect(validateGraph(loop)).toEqual([]);
  });

  it('two triggers are refused', () => {
    expect(validateGraph(g([T, { ...T, id: 't2' }], [{ from: 'trigger', to: 't2' }])).map((i) => i.message)).toContain('A workflow needs exactly one trigger');
  });
});

describe('conditions, waits, splits and trigger filters', () => {
  it('evaluates enum, number and boolean checks', () => {
    const facts = { 'lead.status': 'new', 'lead.score': 72, 'lead.isNri': false, 'contact.hasEmail': true } as const;
    expect(evaluateCondition({ field: 'lead.status', op: 'eq', value: 'new' }, facts)).toBe(true);
    expect(evaluateCondition({ field: 'lead.status', op: 'neq', value: 'new' }, facts)).toBe(false);
    expect(evaluateCondition({ field: 'lead.score', op: 'gt', value: 70 }, facts)).toBe(true);
    expect(evaluateCondition({ field: 'lead.score', op: 'lt', value: 70 }, facts)).toBe(false);
    expect(evaluateCondition({ field: 'lead.status', op: 'in', value: 'open, new' }, facts)).toBe(true);
    expect(evaluateCondition({ field: 'lead.isNri', op: 'is_false' }, facts)).toBe(true);
    expect(evaluateCondition({ field: 'contact.hasEmail', op: 'is_true' }, facts)).toBe(true);
    expect(evaluateCondition({ field: 'lead.temperature', op: 'eq', value: 'hot' }, facts)).toBe(false); // missing fact
    expect(evaluateCondition(undefined, facts)).toBe(false);
  });

  it('wait lengths are capped at 90 days and default to hours', () => {
    expect(waitSeconds({ amount: 2, unit: 'hours' })).toBe(7200);
    expect(waitSeconds({ amount: 3, unit: 'minutes' })).toBe(180);
    expect(waitSeconds({ amount: 400, unit: 'days' })).toBe(90 * 86_400);
    expect(waitSeconds({ amount: -5, unit: 'days' })).toBe(0);
    expect(waitSeconds({ amount: 1 })).toBe(3600);
  });

  it('A/B split is stable for a run and roughly follows the percentage', () => {
    expect(branchSide('run-1', { percentA: 50 })).toBe(branchSide('run-1', { percentA: 50 }));
    expect(branchSide('anything', { percentA: 100 })).toBe('a');
    expect(branchSide('anything', { percentA: 0 })).toBe('b');
    let a = 0;
    for (let i = 0; i < 1000; i++) if (branchSide(`r${i}`, { percentA: 30 }) === 'a') a++;
    expect(a).toBeGreaterThan(220);
    expect(a).toBeLessThan(380);
  });

  it('trigger config keys must match the event data; segment is left to the runner', () => {
    expect(triggerMatches({ stageId: 's1' }, { stageId: 's1' })).toBe(true);
    expect(triggerMatches({ stageId: 's1' }, { stageId: 's2' })).toBe(false);
    expect(triggerMatches({ segmentId: 'x' }, {})).toBe(true);
    expect(triggerMatches({}, undefined)).toBe(true);
  });

  it('describes steps in plain words without dashes', () => {
    const text = [
      describeNode({ kind: 'wait', config: { amount: 1, unit: 'days' } }),
      describeNode({ kind: 'condition', config: { field: 'lead.score', op: 'gt', value: 60 } }),
      describeNode({ kind: 'action', config: { type: 'send_template', channel: 'sms', templateId: 't' } }, { templates: { t: 'visit_reminder_sms' } }),
      describeNode({ kind: 'branch', config: { percentA: 70 } }),
    ];
    expect(text).toEqual(['Wait 1 day', 'Lead score is more than 60', 'Send visit_reminder_sms on SMS', 'Split 70 / 30']);
    for (const t of text) expect(t).not.toMatch(/[–—]/);
  });
});
