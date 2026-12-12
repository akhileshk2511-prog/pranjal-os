'use client';
// The drag-and-drop canvas (React Flow). Loaded on demand by the editor, so the page paints before this chunk arrives.
// Controlled: the editor owns the graph; this file only maps it to React Flow and reports moves, links and deletes.
import '@xyflow/react/dist/style.css';
import * as React from 'react';
import { Background, Controls, Handle, Position, ReactFlow, type Connection, type Edge, type Node, type NodeChangeset, type EdgeChangeset, type NodeProps } from '@xyflow/react';
import { cn } from '@/lib/utils';
import type { WorkflowGraph, NodeKind } from '../graph';

export interface CanvasNodeData extends Record<string, unknown> {
  kind: NodeKind;
  title: string;
  detail: string;
  issue: string | null;
  selected: boolean;
}

const KIND_TITLE: Record<NodeKind, string> = { trigger: 'Trigger', wait: 'Wait', condition: 'Condition', branch: 'Split', action: 'Action', ai: 'AI' };
const KIND_TONE: Record<NodeKind, string> = {
  trigger: 'border-brand-600 bg-brand-50 dark:bg-brand-800',
  wait: 'border-warning bg-surface',
  condition: 'border-info bg-surface',
  branch: 'border-info bg-surface',
  action: 'border-success bg-surface',
  ai: 'border-border bg-surface',
};

function WfNode({ data }: NodeProps<Node<CanvasNodeData>>) {
  const outs: { id: string; label: string | null }[] =
    data.kind === 'condition' ? [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }] : data.kind === 'branch' ? [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] : [{ id: 'out', label: null }];
  return (
    <div
      className={cn('w-56 rounded-md border-2 px-3 py-2 text-left shadow-sm', KIND_TONE[data.kind], data.issue && 'border-danger', data.selected && 'ring-2 ring-ring ring-offset-1')}
      data-testid="wf-node"
      data-kind={data.kind}
      title={data.issue ?? undefined}
    >
      {data.kind !== 'trigger' && <Handle type="target" position={Position.Top} className="!size-3 !bg-neutral-500" />}
      <div className="text-caption font-semibold uppercase tracking-wide text-fg-muted">{data.title}</div>
      <div className="line-clamp-2 text-ui-sm text-fg">{data.detail}</div>
      {data.issue && <div className="mt-1 text-caption text-danger-text">{data.issue}</div>}
      {outs.map((o, i) => (
        <Handle
          key={o.id}
          id={o.id}
          type="source"
          position={Position.Bottom}
          style={outs.length > 1 ? { left: `${((i + 1) * 100) / (outs.length + 1)}%` } : undefined}
          className="!size-3 !bg-neutral-700"
        >
          {o.label && <span className="pointer-events-none absolute top-3 -translate-x-1/2 text-[10px] font-semibold text-fg-muted">{o.label}</span>}
        </Handle>
      ))}
    </div>
  );
}

const nodeTypes = { wf: WfNode };

export interface FlowCanvasProps {
  graph: WorkflowGraph;
  details: Record<string, string>;
  issues: Record<string, string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, pos: { x: number; y: number }) => void;
  onConnect: (from: string, to: string, label?: string) => void;
  onRemoveEdge: (from: string, to: string, label?: string) => void;
  onRemoveNode: (id: string) => void;
  readOnly?: boolean;
}

export default function FlowCanvas(p: FlowCanvasProps) {
  const nodes: Node<CanvasNodeData>[] = React.useMemo(
    () =>
      p.graph.nodes.map((n) => ({
        id: n.id,
        type: 'wf',
        position: n.position,
        deletable: n.kind !== 'trigger',
        selected: n.id === p.selectedId,
        data: { kind: n.kind, title: KIND_TITLE[n.kind], detail: p.details[n.id] ?? '', issue: p.issues[n.id] ?? null, selected: n.id === p.selectedId },
      })),
    [p.graph.nodes, p.details, p.issues, p.selectedId],
  );
  const edges: Edge[] = React.useMemo(
    () =>
      p.graph.edges.map((e) => ({
        id: `${e.from}>${e.to}>${e.label ?? ''}`,
        source: e.from,
        target: e.to,
        sourceHandle: e.label ?? 'out',
        label: e.label === 'yes' ? 'Yes' : e.label === 'no' ? 'No' : e.label?.toUpperCase(),
        animated: false,
      })),
    [p.graph.edges],
  );

  const onNodesChange = (changes: NodeChangeset<Node<CanvasNodeData>>) => {
    for (const c of changes) {
      if (c.type === 'position' && c.position && !p.readOnly) p.onMove(c.id, c.position);
      if (c.type === 'select' && c.selected) p.onSelect(c.id);
      if (c.type === 'remove' && !p.readOnly) p.onRemoveNode(c.id);
    }
  };
  const onEdgesChange = (changes: EdgeChangeset<Edge>) => {
    if (p.readOnly) return;
    for (const c of changes) {
      if (c.type !== 'remove') continue;
      const [from, to, label] = c.id.split('>');
      p.onRemoveEdge(from!, to!, label || undefined);
    }
  };
  const onConnect = (c: Connection) => {
    if (p.readOnly || !c.source || !c.target || c.source === c.target) return;
    p.onConnect(c.source, c.target, c.sourceHandle && c.sourceHandle !== 'out' ? c.sourceHandle : undefined);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onPaneClick={() => p.onSelect(null)}
      nodesDraggable={!p.readOnly}
      nodesConnectable={!p.readOnly}
      fitView
      fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
      minZoom={0.3}
      deleteKeyCode={['Backspace', 'Delete']}
    >
      <Background gap={20} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
