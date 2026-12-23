// Steps the user has put somewhere. They stay exactly there; a step the agent
// added since goes beside the one before it.
import type { Positions } from '../../server/positions.ts';
import type { Flow } from '../../server/model.ts';
import { UNIT } from './route.ts';
import type { Box } from './route.ts';

const APART = 2 * UNIT; // leaves an arrow room to pass
const BESIDE = 7 * UNIT;

export const snap = (n: number) => Math.round(n / UNIT) * UNIT;

export function placeMoved(flow: Flow, positions: Positions, size: (id: string) => { w: number; h: number }): Map<string, Box> {
  const steps = flow.nodes.filter((n) => n.kind !== 'source').map((n) => n.id);
  const boxes = new Map<string, Box>();
  for (const id of steps) if (positions[id]) boxes.set(id, { ...positions[id], ...size(id) });

  const links = flow.edges.filter((e) => e.type === 'next');
  for (let left = steps.filter((id) => !boxes.has(id)); left.length;) {
    const before = (id: string) => links.find((l) => l.to === id && boxes.has(l.from))?.from;
    const after = (id: string) => links.find((l) => l.from === id && boxes.has(l.to))?.to;
    const id = left.find(before) ?? left.find(after) ?? left[0]!;
    const [from, to] = [before(id), after(id)];
    const { w, h } = size(id);
    const near = boxes.get(from ?? to ?? '');
    const spot = near
      ? { x: from ? near.x + near.w + BESIDE : near.x - w - BESIDE, y: near.y + (near.h - h) / 2 }
      : { x: 0, y: Math.max(0, ...[...boxes.values()].map((b) => b.y + b.h + 2 * APART)) };
    boxes.set(id, settle({ ...spot, w, h }, [...boxes.values()]));
    left = left.filter((other) => other !== id);
  }
  return boxes;
}

// The nearest place that is clear of the other steps.
export function settle(box: Box, others: Box[]): Box {
  const start = { ...box, x: snap(box.x), y: snap(box.y) };
  const clear = (b: Box) => others.every((o) => b.x >= o.x + o.w + APART || o.x >= b.x + b.w + APART || b.y >= o.y + o.h + APART || o.y >= b.y + b.h + APART);
  for (let reach = 0; ; reach += UNIT) {
    let best: { box: Box; far: number } | null = null;
    for (let dx = -reach; dx <= reach; dx += UNIT) {
      for (const dy of Math.abs(dx) === reach ? range(-reach, reach) : [-reach, reach]) {
        const there = { ...start, x: start.x + dx, y: start.y + dy };
        const far = Math.hypot(dx, dy);
        if ((!best || far < best.far) && clear(there)) best = { box: there, far };
      }
    }
    if (best) return best.box;
  }
}

const range = (from: number, to: number) => Array.from({ length: (to - from) / UNIT + 1 }, (_, i) => from + i * UNIT);
