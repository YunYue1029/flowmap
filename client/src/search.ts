import type { ProjectTree } from '../../server/flows.ts';

type Flow = ProjectTree['flows'][number];
export type Found = { project: string; flows: (Flow & { hits: Flow['steps'] })[] };

// Every word has to appear somewhere in the project, flow or one of its steps.
// Steps are listed only when the flow would not have matched without them.
export function searchTree(tree: ProjectTree[], query: string): Found[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) {
    return tree.map((p) => ({ ...p, flows: p.flows.map((f) => ({ ...f, hits: [] })) }));
  }
  return tree.flatMap((p) => {
    const flows = p.flows.flatMap((f) => {
      const own = `${p.project} ${f.title} ${f.id} ${f.description}`.toLowerCase();
      const rest = words.filter((w) => !own.includes(w));
      if (!rest.length) return [{ ...f, hits: [] }];
      const hits = f.steps.filter((s) => rest.every((w) => `${s.title} ${s.id}`.toLowerCase().includes(w)));
      return hits.length ? [{ ...f, hits }] : [];
    });
    return flows.length ? [{ project: p.project, flows }] : [];
  });
}
