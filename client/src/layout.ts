// Where everything on the chart goes. arrange.ts offers ways to place the steps;
// this draws each one and keeps the easiest to read. Every position is a multiple
// of UNIT, which is the grid the arrows are routed on.
import type { Edge, Flow, Node } from '../../server/model.ts';
import type { Positions } from '../../server/positions.ts';
import { mainPath, startsAndEnds } from '../../server/order.ts';
import { arrangements } from './arrange.ts';
import type { Arrangement } from './arrange.ts';
import { placeMoved } from './moved.ts';
import { Router, UNIT } from './route.ts';
import type { Box, Line, Point } from './route.ts';

const WIDTH = 200;
const HEIGHT: Record<Node['kind'], number> = { start: 80, step: 80, end: 80, source: 80, decision: 120 };
const CELL_H = 120;
const PITCH_Y = CELL_H + 4 * UNIT;

export type Arrow = { edge: Edge; points: Point[]; label: Box | null };
export type Mark = { text: 'Start' | 'End'; box: Box };
export type Layout = { boxes: Map<string, Box>; marks: Map<string, Mark>; arrows: Arrow[]; bounds: Box };

const drawn = new WeakMap<Flow, Layout>();

// Where the user put the steps, or else the arrangement that reads best.
export function layoutFlow(flow: Flow, positions: Positions | null = null): Layout {
  if (!positions || !flow.nodes.some((n) => positions[n.id])) return arrange(flow);
  const height = new Map(flow.nodes.map((n) => [n.id, HEIGHT[n.kind]]));
  return draw(flow, mainPath(flow), placeMoved(flow, positions, (id) => ({ w: WIDTH, h: height.get(id)! })));
}

function arrange(flow: Flow): Layout {
  const known = drawn.get(flow);
  if (known) return known;
  const main = mainPath(flow);
  const seen = new Set<string>();
  let best: { layout: Layout; cost: number } | null = null;
  for (const spots of arrangements(flow)) {
    const key = JSON.stringify([...spots]);
    if (seen.has(key)) continue;
    seen.add(key);
    const layout = draw(flow, main, toBoxes(flow, spots));
    const cost = costOf(layout);
    if (!best || cost < best.cost) best = { layout, cost };
  }
  drawn.set(flow, best!.layout);
  return best!.layout;
}

function draw(flow: Flow, main: string[], boxes: Map<string, Box>): Layout {
  const marks = placeMarks(flow, boxes);
  const badges = [...[...marks.values()].map((m) => m.box), ...subflowBadges(flow, boxes)];
  const arrows = routeArrows(flow, main, boxes, badges);
  return { boxes, marks, arrows, bounds: boundsOf([...boxes.values(), ...badges], arrows) };
}

// How hard a chart is to read, in units of arrow: long, bent and crossing arrows,
// labels on other arrows, and a chart too big to show at a readable size.
export function costOf({ boxes, arrows, bounds }: Omit<Layout, 'marks'>): number {
  let cost = (3 * Math.max(bounds.w, 1.7 * bounds.h, 1300)) / UNIT; // below 1300 it fits as it is
  const parts = arrows.map((a) => a.points.slice(1).map((q, i) => span(a.points[i]!, q)));
  arrows.forEach((a, i) => {
    cost += parts[i]!.reduce((sum, p) => sum + p.w + p.h, 0) / UNIT + (a.points.length - 2) * 5;
    if (boxes.get(a.edge.to)!.x < boxes.get(a.edge.from)!.x) cost += 5;
    arrows.forEach((b, k) => {
      if (k === i) return;
      if (a.label && parts[k]!.some((p) => overlaps(a.label!, p))) cost += 30;
      if (k < i) return;
      for (const p of parts[i]!) {
        for (const q of parts[k]!) {
          if ((p.h === 0) !== (q.h === 0)) cost += overlaps(p, q) ? 30 : 0;
          else if (a.edge.to !== b.edge.to && meets(p, q)) cost += 50;
        }
      }
    });
  });
  return cost;
}

const span = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

// Two parallel stretches that run over each other.
function meets(a: Box, b: Box): boolean {
  if (a.h === 0) return a.y === b.y && a.x < b.x + b.w && b.x < a.x + a.w;
  return a.x === b.x && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Everything drawn, not only the boxes: arrows and labels reach outside them.
function boundsOf(boxes: Box[], arrows: Arrow[]): Box {
  const parts = [...boxes, ...arrows.flatMap((a) => [...a.points.map((p) => ({ ...p, w: 0, h: 0 })), ...(a.label ? [a.label] : [])])];
  if (!parts.length) return { x: 0, y: 0, w: WIDTH, h: CELL_H };
  const x = Math.min(...parts.map((p) => p.x));
  const y = Math.min(...parts.map((p) => p.y));
  return { x, y, w: Math.max(...parts.map((p) => p.x + p.w)) - x, h: Math.max(...parts.map((p) => p.y + p.h)) - y };
}

// Each gap is as wide as its longest label, and has a lane for every arrow that
// changes rows in it.
function gaps(flow: Flow, spots: Arrangement): number[] {
  const widest: number[] = [];
  const lanes: number[] = [];
  for (const e of flow.edges) {
    const a = spots.get(e.from);
    const b = spots.get(e.to);
    if (!a || !b || a.column === b.column) continue;
    const gap = Math.min(a.column, b.column);
    const near = Math.abs(a.column - b.column) === 1;
    if (a.row !== b.row) lanes[gap] = (lanes[gap] ?? 0) + 1;
    if (near && e.label && a.row === b.row) widest[gap] = Math.max(widest[gap] ?? 0, textWidth(e.label));
  }
  const last = Math.max(0, ...[...spots.values()].map((s) => s.column));
  return Array.from({ length: last }, (_, i) => Math.max(4, Math.ceil(((widest[i] ?? 0) + 30) / UNIT), Math.min(8, 2 + (lanes[i] ?? 0))) * UNIT);
}

function toBoxes(flow: Flow, spots: Arrangement): Map<string, Box> {
  const left = [0];
  for (const gap of gaps(flow, spots)) left.push(left[left.length - 1]! + WIDTH + gap);
  const boxes = new Map<string, Box>();
  for (const n of flow.nodes) {
    const spot = spots.get(n.id);
    if (!spot) continue;
    const h = HEIGHT[n.kind];
    boxes.set(n.id, { x: left[spot.column]!, y: spot.row * PITCH_Y + (CELL_H - h) / 2, w: WIDTH, h });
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
  const router = new Router(boxes, new Set(flow.nodes.filter((n) => n.kind === 'step').map((n) => n.id)));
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
  // Labels keep off the boxes, and off the badges on their edges.
  const finish = (lines: Line[]): Drawn => {
    router.lay(lines);
    const taken = [...boxes.values(), ...badges];
    const arrows = edges.map((edge, i) => {
      const { points } = lines[i]!;
      const label = edge.label ? placeLabel(edge.label, points, taken, router) : null;
      if (label) taken.push(label);
      return { edge, points, label };
    });
    return { lines, arrows, cost: costOf({ boxes, arrows, bounds: boundsOf([...boxes.values(), ...badges], arrows) }) };
  };
  // Takes these arrows out and finds each a new way, in this order.
  const reroute = (lines: Line[], again: number[]): Line[] => {
    const next: (Line | null)[] = lines.map((line, i) => (again.includes(i) ? null : line));
    for (const i of again) {
      router.lay(next.filter((line): line is Line => line !== null));
      next[i] = router.route(edges[i]!.from, edges[i]!.to, edges[i]!.label !== '');
    }
    return next as Line[];
  };
  const first: Line[] = [];
  for (const e of edges) {
    router.lay(first);
    first.push(router.route(e.from, e.to, e.label !== ''));
  }
  return improve(finish(first), (lines, again) => finish(reroute(lines, again))).arrows;
}

type Drawn = { lines: Line[]; arrows: Arrow[]; cost: number };

// An arrow only knew the ones before it, so an early one may be in the way of a
// later one. Now that all are there, gives each a second chance, and those that
// cross one together with it, for as long as the chart gets easier to read.
function improve(drawn: Drawn, retry: (lines: Line[], again: number[]) => Drawn): Drawn {
  let best = drawn;
  const attempt = (again: number[]) => {
    const next = retry(best.lines, again);
    if (next.cost >= best.cost - 0.01) return false;
    best = next;
    return true;
  };
  for (let round = 0, better = true; better && round < ROUNDS; round += 1) {
    better = false;
    for (let i = 0; i < best.lines.length; i += 1) better = attempt([i]) || better;
    for (const [i, k] of crossings(best.arrows)) better = attempt([i, k]) || attempt([k, i]) || better;
  }
  return best;
}

const ROUNDS = 4;

// Which arrows cross, as pairs of places in the list.
export function crossings(arrows: Arrow[]): [number, number][] {
  const parts = arrows.map((a) => a.points.slice(1).map((q, i) => span(a.points[i]!, q)));
  return parts.flatMap((a, i) => parts.flatMap((b, k): [number, number][] =>
    (k > i && a.some((p) => b.some((q) => (p.h === 0) !== (q.h === 0) && overlaps(p, q))) ? [[i, k]] : [])));
}

const LABEL_H = 20;
const LABEL_MAX = 220;
const LABEL_LONG = 100;
const SNUG = 60;

// Close to how wide the label is drawn, with its padding, and never less: a guess
// too wide finds no room where there is some.
export function textWidth(text: string): number {
  let w = 0;
  for (const c of text) w += c.charCodeAt(0) > 0x2e7f ? 12 : /[MWmw]/.test(c) ? 11.6 : /[A-Z]/.test(c) ? 9.3 : /[ .,:;/()|'!ijlftrI-]/.test(c) ? 5.7 : 7.7;
  return Math.min(Math.ceil(w) + 14, LABEL_MAX);
}

// On the arrow, as close to where it starts as there is room for. A long one
// goes along a horizontal stretch if it can, rather than across a vertical one. With
// little room to spare it goes in the middle, so both ends of the line show alike.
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
    const size = horizontal ? w : LABEL_H;
    const steps = length - size < SNUG ? [length / 2] : [];
    for (let d = margin; d <= length - margin; d += 10) steps.push(d);
    for (const d of steps) {
      const x = a.x + Math.sign(b.x - a.x) * d;
      const y = a.y + Math.sign(b.y - a.y) * d;
      (horizontal || w <= LABEL_LONG ? along : across).push({ x: x - w / 2, y: y - LABEL_H / 2, w, h: LABEL_H });
    }
  }
  const spots = [...along, ...across];
  const clear = spots.filter((s) => !taken.some((t) => overlaps(s, t)));
  return clear.find((s) => !router.usedBy(s, points)) || clear[0] || spots[0]
    || onLongest(points, w);
}

// No stretch has room for all of it: the middle of the longest one covers least.
function onLongest(points: Point[], w: number): Box {
  const parts = points.slice(1).map((p, i) => span(points[i]!, p));
  const longest = parts.reduce((a, b) => (b.w + b.h > a.w + a.h ? b : a));
  return { x: longest.x + (longest.w - w) / 2, y: longest.y + (longest.h - LABEL_H) / 2, w, h: LABEL_H };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
