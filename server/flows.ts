// Everything flowmap does with flows. The HTTP routes and the MCP tools are both
// thin callers of this file, so a person and an agent always see the same thing.
import { EventEmitter } from 'node:events';
import { AppError } from './errors.ts';
import { parseFlow } from './model.ts';
import type { Flow, Location, Node } from './model.ts';
import { numberSteps } from './order.ts';
import * as store from './store.ts';

export type Change = { project: string; flow: string };
export const changes = new EventEmitter<{ change: [Change] }>();
changes.setMaxListeners(0);

export type FlowSummary = { id: string; title: string; description: string; error?: string };
export type FlowView = { project: string; flow: Flow; numbers: Record<string, number> };
export type Neighbour = { ref: string; id: string; title: string; label: string };
// path: the location with the project's name in front, the way a person says it.
export type NodeLocation = Location & { path: string };
export type NodeView = {
  ref: string;
  flow: { id: string; title: string };
  number: number | null;
  node: Omit<Node, 'locations'>;
  before: Neighbour[];
  after: Neighbour[];
  reads: Neighbour[];
  writes: Neighbour[];
  used_by: Neighbour[];
  locations: NodeLocation[];
};

export function listFlows(project: string): FlowSummary[] {
  return store.listFlowIds(project).map((id) => summarize(project, id));
}

// One unreadable file must not hide every other flow in the project.
function summarize(project: string, id: string): FlowSummary {
  try {
    const flow = store.readFlow(project, id);
    return { id, title: flow.title, description: flow.description };
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    return { id, title: id, description: '', error: err.message };
  }
}

export function getFlow(project: string, id: string): FlowView {
  const flow = store.readFlow(project, id);
  return { project: store.findProject(project), flow, numbers: numberSteps(flow) };
}

export function saveFlow(projectInput: string, input: unknown) {
  const flow = parseFlow(input);
  const project = store.writeFlow(projectInput, flow);
  changes.emit('change', { project, flow: flow.id });
  return { saved: `${project}/${flow.id}`, numbers: numberSteps(flow), missing_subflows: missingSubflows(project, flow) };
}

export function updateNode(ref: string, patch: Partial<Omit<Node, 'id'>>) {
  const { project, flow, node } = findNode(ref);
  const nodes = flow.nodes.map((n) => (n === node ? { ...n, ...patch, id: n.id } : n));
  return saveFlow(project, { ...flow, nodes });
}

export function deleteFlow(projectInput: string, id: string) {
  const project = store.findProject(projectInput);
  store.removeFlow(project, id);
  changes.emit('change', { project, flow: id });
  return { deleted: `${project}/${id}` };
}

export function getNode(ref: string): NodeView {
  const { project, flow, node } = findNode(ref);
  const { locations, ...rest } = node;
  const link = (id: string, label: string): Neighbour => ({
    ref: `${project}/${flow.id}/${id}`,
    id,
    title: flow.nodes.find((n) => n.id === id)!.title,
    label,
  });
  const out = (type: string) => flow.edges.filter((e) => e.type === type && e.from === node.id).map((e) => link(e.to, e.label));
  const into = (test: (type: string) => boolean) =>
    flow.edges.filter((e) => test(e.type) && e.to === node.id).map((e) => link(e.from, e.label));
  return {
    ref: `${project}/${flow.id}/${node.id}`,
    flow: { id: flow.id, title: flow.title },
    number: numberSteps(flow)[node.id] ?? null,
    node: rest,
    before: into((t) => t === 'next'),
    after: out('next'),
    reads: out('reads'),
    writes: out('writes'),
    used_by: into((t) => t !== 'next'),
    locations: locations.map((l) => ({ ...l, path: `${project}/${l.file}` })),
  };
}

function findNode(ref: string): { project: string; flow: Flow; node: Node } {
  const parts = ref.trim().split('/');
  if (parts.length !== 3) {
    throw new AppError(400, 'invalid_ref', `"${ref}" is not a node reference. It looks like project/flow/node.`);
  }
  const project = store.findProject(parts[0]!);
  const flow = store.readFlow(project, parts[1]!);
  const node = flow.nodes.find((n) => n.id === parts[2]);
  if (!node) {
    throw new AppError(404, 'node_not_found', `Flow "${flow.id}" has no node "${parts[2]}". It has: ${flow.nodes.map((n) => n.id).join(', ')}.`);
  }
  return { project, flow, node };
}

function missingSubflows(project: string, flow: Flow): string[] {
  const known = new Set(store.listFlowIds(project));
  return flow.nodes.flatMap((n) => (n.subflow && !known.has(n.subflow) ? [n.subflow] : []));
}
