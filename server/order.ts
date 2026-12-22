// The order a flow is read in. The client lays the chart out along it, so no node
// built-ins here.
import type { Flow } from './model.ts';

function nextOf(flow: Flow): Map<string, string[]> {
  const next = new Map<string, string[]>();
  for (const e of flow.edges) {
    if (e.type === 'next') next.set(e.from, [...(next.get(e.from) || []), e.to]);
  }
  return next;
}

// The longest way through the flow to an end, ignoring edges that loop back.
// Early exits are short, so the longest path is the one where everything goes
// right; and a long loop body does not win over the way out of the loop.
export function mainPath(flow: Flow): string[] {
  const next = nextOf(flow);
  const nodes = flow.nodes.filter((n) => n.kind !== 'source');
  const entered = new Set(flow.edges.filter((e) => e.type === 'next').map((e) => e.to));
  const start = nodes.find((n) => n.kind === 'start') || nodes.find((n) => !entered.has(n.id)) || nodes[0];
  if (!start) return [];

  const ends = new Set(nodes.filter((n) => n.kind === 'end').map((n) => n.id));
  const finishes = (path: string[]) => ends.has(path[path.length - 1]!);
  const best = new Map<string, string[]>();
  const open = new Set<string>();
  const walk = (id: string): string[] => {
    const known = best.get(id);
    if (known) return known;
    open.add(id);
    let tail: string[] = [];
    for (const to of next.get(id) || []) {
      if (open.has(to)) continue;
      const path = walk(to);
      const better = finishes(path) === finishes(tail) ? path.length > tail.length : finishes(path);
      if (better) tail = path;
    }
    open.delete(id);
    const path = [id, ...tail];
    best.set(id, path);
    return path;
  };
  return walk(start.id);
}
