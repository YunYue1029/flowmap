// Where everything on the chart goes. The main path runs left to right and turns
// back on the next row; branches hang below the step they leave. Every position
// is a multiple of UNIT, which is the grid the arrows are routed on.
import type { Edge, Flow, Node } from '../../server/model.ts';
import { mainPath, startsAndEnds } from '../../server/order.ts';
import { Router, UNIT } from './route.ts';
import type { Box, Point } from './route.ts';

const WIDTH = 200;
const HEIGHT: Record<Node['kind'], number> = { start: 80, step: 80, end: 80, source: 80, decision: 120 };
const CELL_H = 120;
const PITCH_Y = CELL_H + 4 * UNIT;
const MAX_COLUMNS = 5;

export type Arrow = { edge: Edge; points: Point[]; label: Box | null };
export type Mark = { text: 'Start' | 'End'; box: Box };
export type Layout = { boxes: Map<string, Box>; marks: Map<string, Mark>; arrows: Arrow[]; bounds: Box };

export function layoutFlow(flow: Flow): Layout {
  const main = mainPath(flow);
  const cells = placeInCells(flow, main);
  const boxes = toBoxes(flow, cells, columnGap(flow, cells));
  const marks = placeMarks(flow, boxes);
  const badges = [...[...marks.values()].map((m) => m.box), ...subflowBadges(flow, boxes)];
  const arrows = routeArrows(flow, main, boxes, badges);
  return { boxes, marks, arrows, bounds: boundsOf([...boxes.values(), ...badges], arrows) };
}

// Everything drawn, not only the boxes: arrows and labels reach outside them.
function boundsOf(boxes: Box[], arrows: Arrow[]): Box {
  const parts = [...boxes, ...arrows.flatMap((a) => [...a.points.map((p) => ({ ...p, w: 0, h: 0 })), ...(a.label ? [a.label] : [])])];
  if (!parts.length) return { x: 0, y: 0, w: WIDTH, h: CELL_H };
  const x = Math.min(...parts.map((p) => p.x));
  const y = Math.min(...parts.map((p) => p.y));
  return { x, y, w: Math.max(...parts.map((p) => p.x + p.w)) - x, h: Math.max(...parts.map((p) => p.y + p.h)) - y };
}

type Cell = { row: number; column: number; lane: number };

function placeInCells(flow: Flow, main: string[]): Map<string, Cell> {
  const rows = Math.ceil(main.length / MAX_COLUMNS);
  const columns = Math.ceil(main.length / Math.max(rows, 1));
  const cells = new Map<string, Cell>();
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
  loose.forEach((n, i) => cells.set(n.id, { row: rows + Math.floor(i / MAX_COLUMNS), column: i % MAX_COLUMNS, lane: 0 }));
  return cells;
}

// Wide enough for the longest label between two neighbours in a row.
function columnGap(flow: Flow, cells: Map<string, Cell>): number {
  let widest = 0;
  for (const e of flow.edges) {
    const a = cells.get(e.from);
    const b = cells.get(e.to);
    if (!a || !b || !e.label || a.row !== b.row || a.lane !== b.lane || Math.abs(a.column - b.column) !== 1) continue;
    widest = Math.max(widest, textWidth(e.label));
  }
  return Math.max(4, Math.ceil((widest + 30) / UNIT)) * UNIT;
}

function toBoxes(flow: Flow, cells: Map<string, Cell>, gap: number): Map<string, Box> {
  const lanes: number[] = [];
  for (const c of cells.values()) lanes[c.row] = Math.max(lanes[c.row] ?? 0, c.lane);
  const top = lanes.map((_, row) => lanes.slice(0, row).reduce((sum, l) => sum + l + 1, 0));
  const boxes = new Map<string, Box>();
  for (const n of flow.nodes) {
    const c = cells.get(n.id);
    if (!c) continue;
    const h = HEIGHT[n.kind];
    boxes.set(n.id, {
      x: c.column * (WIDTH + gap),
      y: (top[c.row]! + c.lane) * PITCH_Y + (CELL_H - h) / 2,
      w: WIDTH,
      h,
    });
  }
  return boxes;
}

// On the left of a step's top edge, or halfway up a decision's upper left one.
function placeMarks(flow: Flow, boxes: Map<string, Box>): Map<string, Mark> {
  const marks = new Map<string, Mark>();
  for (const [id, text] of startsAndEnds(flow)) {
    const box = boxes.get(id);
    if (!box) continue;
    const w = text === 'Start' ? 44 : 38;
    const decision = flow.nodes.find((n) => n.id === id)!.kind === 'decision';
    const at = decision ? { x: box.x + box.w / 4 - w / 2, y: box.y + box.h / 4 - 10 } : { x: box.x + 16, y: box.y - 10 };
    marks.set(id, { text, box: { ...at, w, h: 20 } });
  }
  return marks;
}

function subflowBadges(flow: Flow, boxes: Map<string, Box>): Box[] {
  return flow.nodes.flatMap((n) => {
    const box = n.subflow && boxes.get(n.id);
    return box ? [{ x: box.x + box.w - 70, y: box.y - 10, w: 62, h: 20 }] : [];
  });
}

function routeArrows(flow: Flow, main: string[], boxes: Map<string, Box>, badges: Box[]): Arrow[] {
  if (!boxes.size) return [];
  const router = new Router(boxes);
  const at = new Map(main.map((id, i) => [id, i]));
  const onMain = (e: Edge) => at.has(e.from) && at.get(e.to) === at.get(e.from)! + 1;
  const distance = (e: Edge) => {
    const a = boxes.get(e.from)!;
    const b = boxes.get(e.to)!;
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  };
  // The main path picks its lanes first, then short arrows, then long detours.
  const edges = flow.edges
    .filter((e) => e.type === 'next')
    .sort((a, b) => Number(onMain(b)) - Number(onMain(a)) || distance(a) - distance(b));
  const routed = edges.map((edge) => ({ edge, points: router.route(edge.from, edge.to, edge.label !== '') }));

  // Labels keep off the boxes, and off the badges on their edges.
  const taken = [...boxes.values(), ...badges];
  return routed.map(({ edge, points }) => {
    const label = edge.label ? placeLabel(edge.label, points, taken, router) : null;
    if (label) taken.push(label);
    return { edge, points, label };
  });
}

const LABEL_H = 20;
const LABEL_MAX = 220;
const LABEL_LONG = 100;

// Rough on purpose: enough to keep a label off the boxes, before it is drawn.
export function textWidth(text: string): number {
  let w = 0;
  for (const c of text) w += c.charCodeAt(0) > 0x2e7f ? 13 : 7.2;
  return Math.min(Math.ceil(w) + 16, LABEL_MAX);
}

// On the arrow, as close to where it starts as there is room for. A long one
// goes along a horizontal stretch if it can, rather than across a vertical one.
function placeLabel(text: string, points: Point[], taken: Box[], router: Router): Box {
  const w = textWidth(text);
  const along: Box[] = [];
  const across: Box[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const horizontal = a.y === b.y;
    const margin = (horizontal ? w : LABEL_H) / 2 + 6;
    if (length < margin * 2) continue;
    for (let d = margin; d <= length - margin; d += 10) {
      const x = a.x + Math.sign(b.x - a.x) * d;
      const y = a.y + Math.sign(b.y - a.y) * d;
      (horizontal || w <= LABEL_LONG ? along : across).push({ x: x - w / 2, y: y - LABEL_H / 2, w, h: LABEL_H });
    }
  }
  const spots = [...along, ...across];
  const clear = spots.filter((s) => !taken.some((t) => overlaps(s, t)));
  const middle = points[Math.floor(points.length / 2)]!;
  return clear.find((s) => !router.usedBy(s, points)) || clear[0] || spots[0]
    || { x: middle.x - w / 2, y: middle.y - LABEL_H / 2, w, h: LABEL_H };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
