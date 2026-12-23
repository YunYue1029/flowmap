// Ways to arrange a flow's steps, for the layout to draw and choose from. A step
// sits in a column, at any half row, wherever its arrows come out shortest and
// cross least.
import type { Flow } from '../../server/model.ts';
import { mainPath } from '../../server/order.ts';

export type Spot = { column: number; row: number };
export type Arrangement = Map<string, Spot>;
type Link = { from: string; to: string; forward: boolean };

const ROUNDS = 8;
const COLUMN = 1.7; // a column is this much wider than a row is high
const CROSSING = 3;
const THROUGH = 3;
const SLANTED = 0.6;

export function arrangements(flow: Flow): Arrangement[] {
  const main = mainPath(flow);
  const links = linksOf(flow, main);
  const found: Arrangement[] = [];
  // The main path in rows that turn back, with the branches placed around it.
  for (const columns of [5, 4, 3, 6]) {
    if (columns !== 5 && main.length <= columns) continue;
    const start = snake(flow, main, columns);
    found.push(start, improve(start, links, new Set(main), false));
  }
  // Everything left to right, each step in a column after the ones it follows.
  found.push(improve(layered(flow, links), links, new Set(), true));
  return found.map(compact);
}

function linksOf(flow: Flow, main: string[]): Link[] {
  const next = new Map<string, string[]>();
  const pairs = new Map<string, { from: string; to: string }>();
  for (const { type, from, to } of flow.edges) {
    if (type !== 'next' || from === to) continue;
    pairs.set(`${from} ${to}`, { from, to });
    next.set(from, [...(next.get(from) || []), to]);
  }
  // An arrow back to a step still being walked closes a loop.
  const back = new Set<string>();
  const state = new Map<string, 'open' | 'done'>();
  const walk = (id: string) => {
    state.set(id, 'open');
    for (const to of next.get(id) || []) {
      if (state.get(to) === 'open') back.add(`${id} ${to}`);
      else if (!state.has(to)) walk(to);
    }
    state.set(id, 'done');
  };
  for (const id of [...main, ...flow.nodes.map((n) => n.id)]) if (!state.has(id)) walk(id);
  return [...pairs].map(([key, l]) => ({ ...l, forward: !back.has(key) }));
}

function snake(flow: Flow, main: string[], most: number): Arrangement {
  const rows = Math.ceil(main.length / most);
  const columns = Math.ceil(main.length / Math.max(rows, 1));
  const cells = new Map<string, { row: number; column: number; lane: number }>();
  const turns = new Set<string>();
  main.forEach((id, i) => {
    const row = Math.floor(i / columns);
    const k = i % columns;
    cells.set(id, { row, column: row % 2 ? columns - 1 - k : k, lane: 0 });
    if (k === columns - 1 && i < main.length - 1) turns.add(id);
  });

  const depth = new Map<string, number>();
  const queue = [...main];
  for (const id of queue) {
    const host = cells.get(id)!;
    for (const e of flow.edges) {
      if (e.type !== 'next' || e.from !== id || cells.has(e.to)) continue;
      // Below the last step of a row is where the path turns, so what branches
      // off there goes outside it instead.
      const outside = turns.has(id);
      const column = outside ? (host.row % 2 ? -1 : columns) : host.column;
      const key = `${host.row}:${column}`;
      const lane = (depth.get(key) ?? (outside ? -1 : 0)) + 1;
      depth.set(key, lane);
      cells.set(e.to, { row: host.row, column, lane });
      queue.push(e.to);
    }
  }

  // Nodes nothing leads to still show, in rows of their own at the bottom.
  const loose = flow.nodes.filter((n) => n.kind !== 'source' && !cells.has(n.id));
  loose.forEach((n, i) => cells.set(n.id, { row: rows + Math.floor(i / most), column: i % most, lane: 0 }));

  const lanes: number[] = [];
  for (const c of cells.values()) lanes[c.row] = Math.max(lanes[c.row] ?? 0, c.lane);
  const top = lanes.map((_, row) => lanes.slice(0, row).reduce((sum, l) => sum + l + 1, 0));
  return new Map([...cells].map(([id, c]) => [id, { column: c.column, row: top[c.row]! + c.lane }]));
}

function layered(flow: Flow, links: Link[]): Arrangement {
  const steps = flow.nodes.filter((n) => n.kind !== 'source').map((n) => n.id);
  const column = new Map(steps.map((id) => [id, 0]));
  for (let moved = true; moved;) {
    moved = false;
    for (const l of links) {
      if (!l.forward || column.get(l.to)! > column.get(l.from)!) continue;
      column.set(l.to, column.get(l.from)! + 1);
      moved = true;
    }
  }
  const spots: Arrangement = new Map();
  for (let c = 0; c <= Math.max(0, ...column.values()); c += 1) {
    const here = steps.filter((id) => column.get(id) === c).map((id) => {
      const before = links.filter((l) => l.to === id && spots.has(l.from)).map((l) => spots.get(l.from)!.row);
      return { id, wish: before.length ? before.reduce((a, b) => a + b, 0) / before.length : 0 };
    }).sort((a, b) => a.wish - b.wish);
    const middle = here.reduce((sum, n) => sum + n.wish, 0) / Math.max(here.length, 1);
    here.forEach(({ id }, i) => spots.set(id, { column: c, row: Math.round((middle + i - (here.length - 1) / 2) * 2) / 2 }));
  }
  return spots;
}

// Moves one step at a time, or swaps two, for as long as that helps. In a chart
// that reads left to right, a step stays in a column after the ones it follows.
function improve(start: Arrangement, links: Link[], fixed: Set<string>, ordered: boolean): Arrangement {
  const spots: Arrangement = new Map(start);
  const ids = [...spots.keys()];
  const free = ids.filter((id) => !fixed.has(id));
  const columns = ids.map((id) => spots.get(id)!.column);
  const rows = ids.map((id) => spots.get(id)!.row);
  const [left, right] = [Math.min(...columns), Math.max(...columns)];
  const [top, bottom] = [Math.min(...rows) - 1, Math.max(...rows) + 1];

  const allowed = (id: string) => {
    const a = spots.get(id)!;
    if (ids.some((o) => o !== id && spots.get(o)!.column === a.column && Math.abs(spots.get(o)!.row - a.row) < 1)) return false;
    return !ordered || links.every((l) => !l.forward || (l.from !== id && l.to !== id) || spots.get(l.from)!.column < spots.get(l.to)!.column);
  };
  // Puts steps somewhere if that is better than where they are.
  const attempt = (moves: [string, Spot][]) => {
    const moving = moves.map(([id]) => id);
    const before = moves.map(([id]) => spots.get(id)!);
    const cost = costOf(moving, spots, links);
    for (const [id, spot] of moves) spots.set(id, spot);
    if (moving.every(allowed) && costOf(moving, spots, links) < cost - 0.001) return true;
    moving.forEach((id, i) => spots.set(id, before[i]!));
    return false;
  };

  for (let round = 0, moved = true; moved && round < ROUNDS; round += 1) {
    moved = false;
    for (const id of free) {
      for (let column = left; column <= right; column += 1) {
        for (let row = top; row <= bottom; row += 0.5) moved = attempt([[id, { column, row }]]) || moved;
      }
      for (const other of free) {
        if (other !== id) moved = attempt([[id, spots.get(other)!], [other, spots.get(id)!]]) || moved;
      }
    }
  }
  return spots;
}

type P = { x: number; y: number };

// What the arrows at these steps, and arrows passing them, cost if drawn straight.
function costOf(moving: string[], spots: Arrangement, links: Link[]): number {
  const at = (id: string): P => ({ x: spots.get(id)!.column * COLUMN, y: spots.get(id)!.row });
  const touches = (l: Link) => moving.includes(l.from) || moving.includes(l.to);
  let cost = 0;
  links.forEach((l, i) => {
    const [a, b] = [at(l.from), at(l.to)];
    const mine = touches(l);
    if (mine) cost += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (a.x !== b.x && a.y !== b.y ? SLANTED : 0);
    for (const id of mine ? spots.keys() : moving) {
      if (id !== l.from && id !== l.to && passes(a, b, at(id))) cost += THROUGH;
    }
    if (!mine) return;
    links.forEach((m, k) => {
      if (k === i || (k < i && touches(m))) return;
      if (l.from === m.from || l.from === m.to || l.to === m.from || l.to === m.to) return;
      if (crosses(a, b, at(m.from), at(m.to))) cost += CROSSING;
    });
  });
  return cost;
}

const side = (a: P, b: P, c: P) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
const crosses = (a: P, b: P, c: P, d: P) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

// Whether a straight line runs over the box around a step.
function passes(a: P, b: P, c: P): boolean {
  const [w, h] = [0.5, 0.25];
  const corners = [{ x: c.x - w, y: c.y - h }, { x: c.x + w, y: c.y + h }, { x: c.x - w, y: c.y + h }, { x: c.x + w, y: c.y - h }] as const;
  return crosses(a, b, corners[0], corners[1]) || crosses(a, b, corners[2], corners[3]);
}

// Starts at zero, and closes gaps no step stands in.
function compact(spots: Arrangement): Arrangement {
  const rows = [...new Set([...spots.values()].map((s) => s.row))].sort((a, b) => a - b);
  const to = new Map<number, number>();
  rows.forEach((row, i) => to.set(row, i ? to.get(rows[i - 1]!)! + Math.min(1, row - rows[i - 1]!) : 0));
  const columns = [...new Set([...spots.values()].map((s) => s.column))].sort((a, b) => a - b);
  return new Map([...spots].map(([id, s]) => [id, { column: columns.indexOf(s.column), row: to.get(s.row)! }]));
}
