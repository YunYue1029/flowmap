// Which flow leads to which. Worked out from the sidebar's tree, which reloads on
// every change, so a link appears as soon as the flow it points at exists.
import type { ProjectTree } from '../../server/flows.ts';
import { hrefFor } from './place.ts';

export type Link = { title: string; href: string };

// The flow a step expands into, or null when it has none or it is not drawn yet.
export function subflowOf(tree: ProjectTree[], project: string, flow: string, node: string): Link | null {
  const step = findFlow(tree, project, flow)?.steps.find((s) => s.id === node);
  return step?.subflow ? linkTo(tree, step.subflow) : null;
}

// The steps that expand into this flow, one for each flow they are in.
export function usedIn(tree: ProjectTree[], project: string, flow: string): Link[] {
  return tree.flatMap((p) => p.flows.flatMap((f) => {
    const step = f.steps.find((s) => s.subflow === `${project}/${flow}`);
    return step ? [{ title: f.title, href: hrefFor(p.project, f.id, step.id) }] : [];
  }));
}

// Text cut into plain pieces and references (project/flow or project/flow/node)
// to something that exists.
export function withLinks(tree: ProjectTree[], text: string): (string | Link)[] {
  return text.split(/([A-Za-z0-9][A-Za-z0-9._-]*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){1,2})/).map((part, i) =>
    (i % 2 && linkTo(tree, part)) || part);
}

function linkTo(tree: ProjectTree[], ref: string): Link | null {
  const [project, flow, node] = ref.split('/');
  const found = findFlow(tree, project!, flow!);
  if (!found) return null;
  if (!node) return { title: found.title, href: hrefFor(project!, flow!) };
  const step = found.steps.find((s) => s.id === node);
  return step ? { title: step.title, href: hrefFor(project!, flow!, node) } : null;
}

const findFlow = (tree: ProjectTree[], project: string, flow: string) =>
  tree.find((p) => p.project === project)?.flows.find((f) => f.id === flow);
