// Finds a way for one arrow between two boxes: right angles only, around every
// other box, preferring few bends and lanes no other arrow is using.
export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

export const UNIT = 20;

const DIRS = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
const BEND = 6;
const SHARED = 30; // more than CROSSING: on one lane, no one can tell two arrows apart
const CROSSING = 25;
const JOINED = 0.5; // a unit shared with an arrow into the same box; a new line costs 1
// Two arrows leaving from one side share a stub, and then nothing says which
// label belongs to which. A long way round is better than that.
const BUSY_SIDE = 40;

// Where an arrow can meet a box: the middle of a side, or beside it.
type Port = Point & { dir: number; key: string; off: boolean };
const OFF_MIDDLE = 4;

// An arrow as routed. open: has no label, so others may join it.
export type Line = { points: Point[]; to: string; open: boolean; start: string; end: string };
type Use = { dir: number; to: string; open: boolean };

export class Router {
  private blocked: Uint8Array;
  private used = new Map<number, Use[]>();
  private sides = new Map<string, 'in' | 'out'>();
  private min: Point;
  private columns: number;
  private rows: number;
  private boxes: Map<string, Box>;
  private flat: Set<string>;

  // flat: the boxes with straight sides, which have room beside the middle.
  constructor(boxes: Map<string, Box>, flat: Set<string>) {
    this.boxes = boxes;
    this.flat = flat;
    const all = [...boxes.values()];
    this.min = { x: Math.min(...all.map((b) => b.x)) - 4 * UNIT, y: Math.min(...all.map((b) => b.y)) - 4 * UNIT };
    this.columns = (Math.max(...all.map((b) => b.x + b.w)) + 4 * UNIT - this.min.x) / UNIT + 1;
    this.rows = (Math.max(...all.map((b) => b.y + b.h)) + 4 * UNIT - this.min.y) / UNIT + 1;
    this.blocked = new Uint8Array(this.columns * this.rows);
    for (const b of all) {
      for (let x = b.x; x <= b.x + b.w; x += UNIT) {
        for (let y = b.y; y <= b.y + b.h; y += UNIT) this.blocked[this.cell(x, y)] = 1;
      }
    }
  }

  // The arrows that are already there: the next route keeps clear of these.
  lay(lines: Line[]): void {
    this.used.clear();
    this.sides.clear();
    for (const { points, to, open, start, end } of lines) {
      if (!start) continue;
      this.sides.set(start, 'out');
      if (!this.sides.has(end)) this.sides.set(end, 'in');
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1]!;
        const b = points[i]!;
        const dir = DIRS.findIndex((d) => d.x === Math.sign(b.x - a.x) && d.y === Math.sign(b.y - a.y));
        for (const p of expand([a, b])) {
          const cell = this.cell(p.x, p.y);
          const uses = this.used.get(cell);
          if (!uses) this.used.set(cell, [{ dir, to, open }]);
          else if (!uses.some((u) => u.to === to && u.dir === dir && u.open === open)) uses.push({ dir, to, open });
        }
      }
    }
  }

  route(from: string, to: string, labelled: boolean): Line {
    const source = this.ports(from);
    const target = this.ports(to);
    const self = from === to;
    const queue = new Heap<State>();
    const best = new Float64Array(this.columns * this.rows * 4).fill(Infinity);
    const push = (s: State) => {
      const key = s.cell * 4 + s.dir;
      if (s.cost >= best[key]!) return;
      best[key] = s.cost;
      queue.push(s.cost, s);
    };
    const outside = (p: Port) => this.cell(p.x + DIRS[p.dir]!.x * UNIT, p.y + DIRS[p.dir]!.y * UNIT);

    source.forEach((p, start) => {
      if (self && (p.dir !== 0 || p.off)) return;
      const busy = (this.sides.has(p.key) ? BUSY_SIDE : 0) + (p.off ? OFF_MIDDLE : 0);
      push({ cell: outside(p), dir: p.dir, cost: busy, prev: null, start, end: -1 });
    });
    const goals = new Map<number, number>();
    target.forEach((p, end) => { if (!self || (p.dir === 1 && !p.off)) goals.set(outside(p), end); });

    for (let s = queue.pop(); s; s = queue.pop()) {
      if (s.end >= 0) return this.finish(s, source[s.start]!, target[s.end]!, to, !labelled);
      if (s.cost > best[s.cell * 4 + s.dir]!) continue;
      const end = goals.get(s.cell);
      if (end !== undefined && s.dir !== target[end]!.dir) { // the same way would have to turn straight back
        const p = target[end]!;
        const busy = (this.sides.get(p.key) === 'out' ? BUSY_SIDE : 0) + (p.off ? OFF_MIDDLE : 0);
        queue.push(s.cost + busy + (s.dir === (p.dir + 2) % 4 ? 0 : BEND), { ...s, cost: s.cost + busy, end });
      }
      const column = s.cell % this.columns;
      const row = (s.cell - column) / this.columns;
      for (let dir = 0; dir < 4; dir += 1) {
        if (dir === (s.dir + 2) % 4) continue;
        const d = DIRS[dir]!;
        if (column + d.x < 0 || row + d.y < 0 || column + d.x >= this.columns || row + d.y >= this.rows) continue;
        const cell = s.cell + d.x + d.y * this.columns;
        if (this.blocked[cell]) continue;
        const cost = s.cost + (dir === s.dir ? 0 : BEND) + this.step(s, cell, dir, to);
        push({ cell, dir, cost, prev: s, start: s.start, end: -1 });
      }
    }
    // Walled in: a straight line beats no line.
    return { points: [source[0]!, target[0]!].map(({ x, y }) => ({ x, y })), to, open: !labelled, start: '', end: '' };
  }

  // The price of one more unit in this direction. An arrow without a label may be
  // joined by others into the same box, and sharing the rest of its way is cheaper
  // than a line of its own. Joining a labelled one would borrow its label.
  private step(s: State, cell: number, dir: number, to: string): number {
    const joins = (u: Use) => u.to === to && u.open;
    const across = (u: Use) => u.dir % 2 !== dir % 2;
    let cost = 1;
    const uses = this.used.get(cell);
    if (uses) {
      if (uses.some((u) => joins(u) && u.dir === dir)) cost = JOINED;
      for (const u of uses) {
        if (across(u)) cost += joins(u) ? 0 : CROSSING;
        else if (u.to !== to || (u.open && u.dir !== dir)) cost += SHARED;
        else if (!u.open) cost += 1;
      }
    }
    // Reaching an arrow is joining it. Only going straight on is crossing it.
    if (dir === s.dir && this.used.get(s.cell)?.some((u) => joins(u) && across(u))) cost += CROSSING;
    return cost;
  }

  // Which lanes a label at this place would cover, other than its own arrow's.
  usedBy(box: Box, own: Point[]): boolean {
    const mine = new Set(expand(own).map((p) => this.cell(p.x, p.y)));
    for (let x = Math.ceil(box.x / UNIT) * UNIT; x <= box.x + box.w; x += UNIT) {
      for (let y = Math.ceil(box.y / UNIT) * UNIT; y <= box.y + box.h; y += UNIT) {
        const cell = this.cell(x, y);
        const uses = this.used.get(cell);
        if (uses && !(mine.has(cell) && uses.length === 1)) return true;
      }
    }
    return false;
  }

  // Labels can reach outside the grid: there is nothing there.
  private cell(x: number, y: number): number {
    const column = (x - this.min.x) / UNIT;
    const row = (y - this.min.y) / UNIT;
    return column < 0 || row < 0 || column >= this.columns || row >= this.rows ? -1 : column + row * this.columns;
  }

  // The top has no room beside its middle: that is where the badges are.
  private ports(id: string): Port[] {
    const b = this.boxes.get(id)!;
    return DIRS.flatMap((d, dir) => {
      const middle = { x: b.x + ((1 + d.x) * b.w) / 2, y: b.y + ((1 + d.y) * b.h) / 2 };
      const beside = !this.flat.has(id) || dir === 3 ? [] : d.y ? [-2 * UNIT, 2 * UNIT] : [-UNIT, UNIT];
      return [0, ...beside].map((by) => ({
        x: middle.x + (d.y ? by : 0), y: middle.y + (d.y ? 0 : by), dir, key: `${id}:${dir}:${by}`, off: by !== 0,
      }));
    });
  }

  private finish(last: State, start: Port, end: Port, to: string, open: boolean): Line {
    const middle: Point[] = [];
    for (let s: State | null = last; s; s = s.prev) {
      const column = s.cell % this.columns;
      middle.push({ x: this.min.x + column * UNIT, y: this.min.y + ((s.cell - column) / this.columns) * UNIT });
    }
    const points = simplify([start, ...middle.reverse(), end].map(({ x, y }) => ({ x, y })));
    return { points, to, open, start: start.key, end: end.key };
  }
}

type State = { cell: number; dir: number; cost: number; prev: State | null; start: number; end: number };

function simplify(points: Point[]): Point[] {
  return points.filter((p, i) => {
    const a = points[i - 1];
    const b = points[i + 1];
    if (a && a.x === p.x && a.y === p.y) return false;
    return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

function expand(points: Point[]): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / UNIT;
    for (let k = 0; k <= steps; k += 1) {
      out.push({ x: a.x + Math.sign(b.x - a.x) * k * UNIT, y: a.y + Math.sign(b.y - a.y) * k * UNIT });
    }
  }
  return out;
}

class Heap<T> {
  private items: { cost: number; value: T }[] = [];

  push(cost: number, value: T): void {
    const a = this.items;
    a.push({ cost, value });
    for (let i = a.length - 1; i > 0;) {
      const up = (i - 1) >> 1;
      if (a[up]!.cost <= a[i]!.cost) break;
      [a[up], a[i]] = [a[i]!, a[up]!];
      i = up;
    }
  }

  pop(): T | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (!top || !last) return undefined;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let low = i;
        for (const child of [2 * i + 1, 2 * i + 2]) {
          if (child < a.length && a[child]!.cost < a[low]!.cost) low = child;
        }
        if (low === i) break;
        [a[low], a[i]] = [a[i]!, a[low]!];
        i = low;
      }
    }
    return top.value;
  }
}
