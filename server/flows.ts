// Everything flowmap does with flows. The HTTP routes and the MCP tools are both
// thin callers of this file, so a person and an agent always see the same thing.
import { EventEmitter } from 'node:events';
import { AppError } from './errors.ts';
import * as folders from './folders.ts';
import { parseFlow } from './model.ts';
import type { Flow, Location, Node } from './model.ts';
import * as store from './store.ts';

// flow is null when only the folders changed.
export type Change = { project: string; flow: string | null };
export const changes = new EventEmitter<{ change: [Change] }>();
changes.setMaxListeners(0);

export type FlowSummary = { id: string; title: string; description: string; commit?: string; folder: string | null; error?: string };
// What the sidebar shows and searches.
export type ProjectTree = {
  project: string;
  folders: string[];
  flows: (FlowSummary & { steps: { id: string; title: string; subflow?: string }[] })[];
};
export type FlowView = { project: string; flow: Flow };
export type Neighbour = { ref: string; id: string; title: string; label: string };
// path: the location with the project's name in front, the way a person says it.
export type NodeLocation = Location & { path: string };
export type NodeView = {
  ref: string;
  flow: { id: string; title: string; commit?: string };
  node: Omit<Node, 'locations'>;
  before: Neighbour[];
  after: Neighbour[];
  reads: Neighbour[];
  writes: Neighbour[];
  used_by: Neighbour[];
  locations: NodeLocation[];
};

export function getTree(): ProjectTree[] {
  return store.listProjects().map(projectTree);
}

export function listFlows(projectInput: string): FlowSummary[] {
  return projectTree(store.findProject(projectInput)).flows.map(({ steps, ...summary }) => summary);
}

function projectTree(project: string): ProjectTree {
  const { names, folderOf } = folders.listFolders(project);
  const flows = store.listFlowIds(project).map((id) => {
    const folder = folderOf(id);
    try {
      const { title, description, commit, nodes } = store.readFlow(project, id);
      return { id, title, description, commit, folder, steps: nodes.map((n) => ({ id: n.id, title: n.title, subflow: n.subflow && fullRef(project, n.subflow) })) };
    } catch (err) {
      // One unreadable file must not hide every other flow.
      if (!(err instanceof AppError)) throw err;
      return { id, title: id, description: '', folder, error: err.message, steps: [] };
    }
  });
  return { project, folders: names, flows: flows.sort((a, b) => a.title.localeCompare(b.title)) };
}

export function createFolder(projectInput: string, name: string) {
  const project = store.findProject(projectInput);
  const created = folders.createFolder(project, name);
  changes.emit('change', { project, flow: null });
  return { name: created };
}

export function renameFolder(projectInput: string, from: string, to: string) {
  const project = store.findProject(projectInput);
  const name = folders.renameFolder(project, from, to);
  changes.emit('change', { project, flow: null });
  return { name };
}

export function deleteFolder(projectInput: string, name: string) {
  const project = store.findProject(projectInput);
  folders.deleteFolder(project, name);
  changes.emit('change', { project, flow: null });
  return { deleted: name };
}

export function moveFlow(projectInput: string, id: string, folder: string | null) {
  const project = store.findProject(projectInput);
  store.readFlow(project, id);
  folders.fileFlow(project, id, folder);
  changes.emit('change', { project, flow: null });
  return { flow: id, folder };
}

export function getFlow(project: string, id: string): FlowView {
  const flow = store.readFlow(project, id);
  return { project: store.findProject(project), flow };
}

// Without a folder, the flow stays wherever it is filed.
export function saveFlow(projectInput: string, input: unknown, folder?: string) {
  const flow = parseFlow(input);
  if (folder !== undefined) folders.checkFolderName(folder);
  const project = store.writeFlow(projectInput, flow);
  if (folder !== undefined) folders.fileFlow(project, flow.id, folders.ensureFolder(project, folder));
  changes.emit('change', { project, flow: flow.id });
  return { saved: `${project}/${flow.id}`, missing_subflows: missingSubflows(project, flow) };
}

// Without a commit the flow keeps its old one: the other steps were not checked.
export function updateNode(ref: string, patch: Partial<Omit<Node, 'id'>>, commit?: string) {
  const { project, flow, node } = findNode(ref);
  const nodes = flow.nodes.map((n) => (n === node ? { ...n, ...patch, id: n.id } : n));
  return saveFlow(project, { ...flow, nodes, commit: commit ?? flow.commit });
}

export function deleteFlow(projectInput: string, id: string) {
  const project = store.findProject(projectInput);
  store.removeFlow(project, id);
  folders.fileFlow(project, id, null);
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
    flow: { id: flow.id, title: flow.title, commit: flow.commit },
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
  const known = new Set(store.listProjects().flatMap((p) => store.listFlowIds(p).map((id) => `${p}/${id}`)));
  return flow.nodes.flatMap((n) => (n.subflow && !known.has(fullRef(project, n.subflow)) ? [n.subflow] : []));
}

// project/flow, with the project spelled the way it is stored.
function fullRef(project: string, subflow: string): string {
  if (!subflow.includes('/')) return `${project}/${subflow}`;
  const [name, flow] = subflow.split('/');
  return `${store.listProjects().find((p) => p.toLowerCase() === name!.toLowerCase()) ?? name}/${flow}`;
}
