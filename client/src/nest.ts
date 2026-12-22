import type { ProjectTree } from '../../server/flows.ts';

type Flow = ProjectTree['flows'][number];
export type Nested<F> = { flow: F; children: Nested<F>[] };

// A project's flows with each sub-flow under the flows that use it, in the order
// their steps do. One filed in a folder of its own stays there instead.
export function nestFlows<F extends Flow>(project: string, flows: F[]): Nested<F>[] {
  const byRef = new Map(flows.map((f) => [`${project}/${f.id}`, f]));
  const childrenOf = (parent: F): F[] => {
    const used = new Set(parent.steps.flatMap((s) => byRef.get(s.subflow ?? '') ?? []));
    return [...used].filter((f) => f !== parent && (f.folder === null || f.folder === parent.folder));
  };

  const placed = new Set<F>();
  const place = (flow: F, above: F[]): Nested<F> => {
    placed.add(flow);
    const path = [...above, flow];
    return { flow, children: childrenOf(flow).filter((f) => !path.includes(f)).map((f) => place(f, path)) };
  };
  const nested = new Set(flows.flatMap(childrenOf));
  const roots = flows.filter((f) => !nested.has(f)).map((f) => place(f, []));
  // Flows that only lead to each other have no top one, so the first becomes it.
  for (const f of flows) if (!placed.has(f)) roots.push(place(f, []));
  return roots;
}
