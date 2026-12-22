// Finds a way for one arrow between two boxes: right angles only, around every
// other box, preferring few bends and lanes no other arrow is using.
export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };

export const UNIT = 20;

const DIRS = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
const BEND = 6;
const SHARED = 12;
const CROSSING = 25;
const JOINED = 0.5; // a unit shared with an arrow into the same box; a new line costs 1
// Two arrows leaving from one side share a stub, and then nothing says which
// label belongs to which. A long way round is better than that.
const BUSY_SIDE = 40;

// open: has no label, so others may join it.
type Use = { dir: number; to: string; open: boolean };

export class Router {
  private blocked = new Set<string>();
  private used = new Map<string, Use[]>();
  private sides = new Map<string, 'in' | 'out'>();
  private min: Point;
  private max: Point;
  private boxes: Map<string, Box>;

  constructor(boxes: Map<string, Box>) {
    this.boxes = boxes;
    const all = [...boxes.values()];
    this.min = { x: Math.min(...all.map((b) => b.x)) - 4 * UNIT, y: Math.min(...all.map((b) => b.y)) - 4 * UNIT };
    this.max = { x: Math.max(...all.map((b) => b.x + b.w)) + 4 * UNIT, y: Math.max(...all.map((b) => b.y + b.h)) + 4 * UNIT };
    for (const b of all) {
      for (let x = b.x; x <= b.x + b.w; x += UNIT) {
        for (let y = b.y; y <= b.y + b.h; y += UNIT) this.blocked.add(`${x},${y}`);
      }
    }
  }

  route(from: string, to: string, labelled: boolean): Point[] {
    const source = this.ports(from);
    const target = this.ports(to);
    const self = from === to;
    const queue = new Heap<State>();
    const best = new Map<string, number>();
    const push = (s: State) => {
      const key = `${s.x},${s.y},${s.dir}`;
      if (s.cost >= (best.get(key) ?? Infinity)) return;
      best.set(key, s.cost);
      queue.push(s.cost, s);
    };

    source.forEach((p, dir) => {
      if (self && dir !== 0) return;
      const busy = this.sides.has(`${from}:${dir}`) ? BUSY_SIDE : 0;
      push({ x: p.x + DIRS[dir]!.x * UNIT, y: p.y + DIRS[dir]!.y * UNIT, dir, cost: busy, prev: null, start: dir, end: -1 });
    });

    for (let s = queue.pop(); s; s = queue.pop()) {
      if (s.end >= 0) return this.finish(s, source[s.start]!, target[s.end]!, from, to, !labelled);
      if (s.cost > best.get(`${s.x},${s.y},${s.dir}`)!) continue;
      target.forEach((p, side) => {
        if (self && side !== 1) return;
        if (s.x !== p.x + DIRS[side]!.x * UNIT || s.y !== p.y + DIRS[side]!.y * UNIT) return;
        const inward = (side + 2) % 4;
        if (s.dir === side) return; // would have to turn straight back
        const busy = this.sides.get(`${to}:${side}`) === 'out' ? BUSY_SIDE : 0;
        queue.push(s.cost + busy + (s.dir === inward ? 0 : BEND), { ...s, cost: s.cost + busy, end: side });
      });
      DIRS.forEach((d, dir) => {
        if (dir === (s.dir + 2) % 4) return;
        const x = s.x + d.x * UNIT;
        const y = s.y + d.y * UNIT;
        if (x < this.min.x || y < this.min.y || x > this.max.x || y > this.max.y) return;
        const at = `${x},${y}`;
        if (this.blocked.has(at)) return;
        const cost = s.cost + (dir === s.dir ? 0 : BEND) + this.step(s, at, dir, to);
        push({ x, y, dir, cost, prev: s, start: s.start, end: -1 });
      });
    }
    return [source[0]!, target[0]!]; // walled in: a straight line beats no line
  }

  // The price of one more unit in this direction. An arrow without a label may be
  // joined by others into the same box, and sharing the rest of its way is cheaper
  // than a line of its own. Joining a labelled one would borrow its label.
  private step(s: State, at: string, dir: number, to: string): number {
    const joins = (u: Use) => u.to === to && u.open;
    const across = (u: Use) => u.dir % 2 !== dir % 2;
    const uses = this.used.get(at) || [];
    let cost = uses.some((u) => joins(u) && u.dir === dir) ? JOINED : 1;
    for (const u of uses) {
      if (across(u)) cost += joins(u) ? 0 : CROSSING;
      else if (u.to !== to || (u.open && u.dir !== dir)) cost += SHARED;
      else if (!u.open) cost += 1;
    }
    // Reaching an arrow is joining it. Only going straight on is crossing it.
    if (dir === s.dir && (this.used.get(`${s.x},${s.y}`) || []).some((u) => joins(u) && across(u))) cost += CROSSING;
    return cost;
  }

  // Which lanes a label at this place would cover, other than its own arrow's.
  usedBy(box: Box, own: Point[]): boolean {
    const mine = new Set(expand(own).map((p) => `${p.x},${p.y}`));
    for (let x = Math.ceil(box.x / UNIT) * UNIT; x <= box.x + box.w; x += UNIT) {
      for (let y = Math.ceil(box.y / UNIT) * UNIT; y <= box.y + box.h; y += UNIT) {
        const key = `${x},${y}`;
        if (this.used.has(key) && !(mine.has(key) && this.used.get(key)!.length === 1)) return true;
      }
    }
    return false;
  }

  // The middle of each side, indexed like DIRS.
  private ports(id: string): Point[] {
    const b = this.boxes.get(id)!;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return [{ x: b.x + b.w, y: cy }, { x: cx, y: b.y + b.h }, { x: b.x, y: cy }, { x: cx, y: b.y }];
  }

  private finish(last: State, start: Point, end: Point, from: string, to: string, open: boolean): Point[] {
    const middle: Point[] = [];
    for (let s: State | null = last; s; s = s.prev) middle.unshift({ x: s.x, y: s.y });
    const points = simplify([start, ...middle, end]);
    this.sides.set(`${from}:${last.start}`, 'out');
    if (!this.sides.has(`${to}:${last.end}`)) this.sides.set(`${to}:${last.end}`, 'in');
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const dir = DIRS.findIndex((d) => d.x === Math.sign(b.x - a.x) && d.y === Math.sign(b.y - a.y));
      for (const p of expand([a, b])) {
        const key = `${p.x},${p.y}`;
        this.used.set(key, [...(this.used.get(key) || []).filter((u) => u.to !== to || u.dir !== dir || u.open !== open), { dir, to, open }]);
      }
    }
    return points;
  }
}

type State = Point & { dir: number; cost: number; prev: State | null; start: number; end: number };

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
