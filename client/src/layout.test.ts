import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFlow } from '../../server/model.ts';
import { mainPath, startsAndEnds } from '../../server/order.ts';
import { crossings, layoutFlow, overlaps } from './layout.ts';
import { settle } from './moved.ts';

const flow = parseFlow({
  id: 'cve', title: 'CVE',
  nodes: [
    ...['validate', 'record', 'cache', 'query', 'merge', 'store'].map((id) => ({ id, title: id })),
    ...['usable', 'fresh'].map((id) => ({ id, title: id, kind: 'decision' })),
    ...['json', 'bad', 'status'].map((id) => ({ id, title: id, kind: 'end' })),
  ],
  edges: [
    { from: 'validate', to: 'record' }, { from: 'validate', to: 'bad', label: 'Invalid' }, { from: 'record', to: 'usable' },
    { from: 'usable', to: 'cache', label: 'Yes' }, { from: 'usable', to: 'status', label: 'No' }, { from: 'cache', to: 'fresh' },
    { from: 'fresh', to: 'query', label: 'No' }, { from: 'fresh', to: 'json', label: 'Yes, return cached record' },
    { from: 'query', to: 'merge' }, { from: 'merge', to: 'store' }, { from: 'store', to: 'json' },
  ],
});

test('the main path is the longest way to an end', () => {
  assert.deepEqual(mainPath(flow), ['validate', 'record', 'usable', 'cache', 'fresh', 'query', 'merge', 'store', 'json']);
});

test('a loop body does not become the main path', () => {
  const loop = parseFlow({
    id: 'loop', title: 'Loop',
    nodes: [{ id: 'more', title: 'More?', kind: 'decision' }, { id: 'a', title: 'a' }, { id: 'b', title: 'b' }, { id: 'c', title: 'c' }, { id: 'done', title: 'done', kind: 'end' }],
    edges: [{ from: 'more', to: 'a', label: 'Yes' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'more' }, { from: 'more', to: 'done', label: 'No' }],
  });
  assert.deepEqual(mainPath(loop), ['more', 'done']);
});

// Three checks that each lead to the same two results.
const shared = parseFlow({
  id: 'shared', title: 'Shared results',
  nodes: [...['distro', 'redhat', 'ubuntu', 'range'].map((id) => ({ id, title: id })), ...['safe', 'hit', 'unsure'].map((id) => ({ id, title: id, kind: 'end' }))],
  edges: [
    { from: 'distro', to: 'redhat', label: 'Red Hat' }, { from: 'distro', to: 'ubuntu', label: 'Ubuntu' }, { from: 'distro', to: 'range', label: 'Other' },
    { from: 'redhat', to: 'hit', label: 'Affected' }, { from: 'redhat', to: 'safe', label: 'Fixed' }, { from: 'redhat', to: 'range', label: 'Unknown' },
    { from: 'ubuntu', to: 'hit', label: 'Affected' }, { from: 'ubuntu', to: 'safe', label: 'Fixed' }, { from: 'ubuntu', to: 'range', label: 'Unknown' },
    { from: 'range', to: 'safe', label: 'Outside' }, { from: 'range', to: 'hit', label: 'Inside' }, { from: 'range', to: 'unsure', label: 'Unclear' },
  ],
});

test('steps are placed where arrows hardly cross', () => {
  const lines = layoutFlow(shared).arrows.map(({ points }) => points.slice(1).map((q, i) => {
    const p = points[i]!;
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
  }));
  let crossings = 0;
  lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => a.forEach((p) => b.forEach((q) => {
    if ((p.h === 0) !== (q.h === 0) && overlaps(p, q)) crossings += 1;
  }))));
  assert.ok(crossings <= 1, `${crossings} crossings`);
});

test('the same flow is always drawn the same way', () => {
  assert.deepEqual(layoutFlow(structuredClone(shared)), layoutFlow(shared));
});

test('every step gets a place, even one nothing leads to', () => {
  const loose = parseFlow({ id: 'loose', title: 'Loose', nodes: ['a', 'b', 'c'].map((id) => ({ id, title: id })), edges: [{ from: 'a', to: 'b' }] });
  assert.equal(layoutFlow(loose).boxes.size, 3);
  assert.equal(layoutFlow(parseFlow({ id: 'one', title: 'One', nodes: [{ id: 'a', title: 'a' }], edges: [] })).boxes.size, 1);
});

for (const drawn of [flow, shared]) test(`no box, arrow or label runs over another box: ${drawn.id}`, () => {
  const { boxes, arrows } = layoutFlow(drawn);
  const all = [...boxes.values()];
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b))));
  for (const { points, label } of arrows) {
    if (label) all.forEach((b) => assert.ok(!overlaps(label, b)));
    for (let i = 1; i < points.length; i += 1) {
      const [p, q] = [points[i - 1]!, points[i]!];
      const line = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
      all.forEach((b) => assert.ok(!overlaps(line, b)));
    }
  }
});

test('a branch joins the line it would meet anyway, instead of going round', () => {
  const skip = parseFlow({
    id: 'skip', title: 'Skip',
    nodes: [...['a', 'b', 'c', 'copy', 'name', 'fill', 'save', 'end'].map((id) => ({ id, title: id })), { id: 'found', title: 'found?', kind: 'decision' }],
    edges: [
      { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'found' }, { from: 'found', to: 'copy', label: 'Yes' }, { from: 'found', to: 'name', label: 'No' },
      { from: 'copy', to: 'name' }, { from: 'name', to: 'fill' }, { from: 'fill', to: 'save' }, { from: 'save', to: 'end' },
    ],
  });
  const { boxes, arrows } = layoutFlow(skip);
  const { points } = arrows.find((a) => a.edge.from === 'found' && a.edge.to === 'name')!;
  const found = boxes.get('found')!;
  const name = boxes.get('name')!;
  assert.ok(points.every((p) => p.y >= found.y && p.x <= name.x + name.w));
});

test('the first step and every way out are marked, whatever their kind', () => {
  assert.deepEqual(Object.fromEntries(startsAndEnds(flow)), { validate: 'Start', json: 'End', bad: 'End', status: 'End' });
  const loop = parseFlow({
    id: 'loop', title: 'Loop',
    nodes: [{ id: 'more', title: 'More?', kind: 'decision' }, { id: 'a', title: 'a' }, { id: 'done', title: 'done' }, { id: 'db', title: 'db', kind: 'source' }],
    edges: [{ from: 'more', to: 'a', label: 'Yes' }, { from: 'a', to: 'more' }, { from: 'more', to: 'done', label: 'No' }, { from: 'a', to: 'db', type: 'reads' }],
  });
  assert.deepEqual(Object.fromEntries(startsAndEnds(loop)), { more: 'Start', done: 'End' });
});

test('no arrow label covers a start or end mark', () => {
  const { marks, arrows } = layoutFlow(flow);
  for (const { label } of arrows) for (const { box } of marks.values()) assert.ok(!label || !overlaps(label, box));
});

test('steps the user moved stay put, and a new one goes in a free place beside the step before it', () => {
  const moved = Object.fromEntries([...layoutFlow(shared).boxes].map(([id, { x, y }]) => [id, { x, y }]));
  moved.hit = { x: 1200, y: -300 };
  const grown = parseFlow({ ...shared, nodes: [...shared.nodes, { id: 'extra', title: 'extra' }], edges: [...shared.edges, { from: 'range', to: 'extra' }] });
  const { boxes } = layoutFlow(grown, moved);
  for (const [id, at] of Object.entries(moved)) assert.deepEqual({ x: boxes.get(id)!.x, y: boxes.get(id)!.y }, at);
  const extra = boxes.get('extra')!;
  boxes.forEach((box, id) => assert.ok(id === 'extra' || !overlaps(box, extra), id));
});

test('a step dropped on another one ends up next to it', () => {
  const other = { x: 0, y: 0, w: 200, h: 80 };
  const there = settle({ x: 33, y: 71, w: 200, h: 120 }, [other]);
  assert.ok(!overlaps(there, other));
  assert.ok(there.x % 20 === 0 && there.y % 20 === 0 && Math.hypot(there.x - 33, there.y - 71) < 80);
});

test('an arrow drawn early moves out of the way of a later one', () => {
  const at = {
    fetch: [0, 0], expiry: [300, 0], query: [680, 0], redhat: [680, 200], ubuntu: [300, 200], save: [680, 400], verdict: [300, 400], result: [0, 400],
  };
  const search = parseFlow({
    id: 'search', title: 'Search', nodes: Object.keys(at).map((id) => ({ id, title: id })),
    edges: [
      { from: 'fetch', to: 'expiry', label: '記錄可用' }, { from: 'fetch', to: 'verdict', label: '連不上，改用舊資料' }, { from: 'expiry', to: 'verdict', label: '快取都夠新' },
      { from: 'expiry', to: 'query', label: '同時更新：CPE 與風險' }, { from: 'expiry', to: 'redhat', label: '同時更新：Red Hat' }, { from: 'expiry', to: 'ubuntu', label: '同時更新：Ubuntu' },
      { from: 'query', to: 'save' }, { from: 'redhat', to: 'save' }, { from: 'ubuntu', to: 'save' }, { from: 'save', to: 'verdict' }, { from: 'verdict', to: 'result' },
    ],
  });
  const { arrows } = layoutFlow(search, Object.fromEntries(Object.entries(at).map(([id, [x, y]]) => [id, { x: x!, y: y! }])));
  assert.deepEqual(crossings(arrows), []);
});

test('a label between two steps sits in the middle, however little room there is', () => {
  for (const label of ['有', '無法確定', '公告受影響', 'Ubuntu 版本']) {
    for (const gap of [60, 80, 100]) {
      const pair = parseFlow({ id: 'pair', title: 'Pair', nodes: ['a', 'b'].map((id) => ({ id, title: id })), edges: [{ from: 'a', to: 'b', label }] });
      const box = layoutFlow(pair, { a: { x: 0, y: 0 }, b: { x: 200 + gap, y: 0 } }).arrows[0]!.label!;
      const [left, right] = [box.x - 200, 200 + gap - box.x - box.w];
      assert.ok(Math.abs(left - right) < 1 || (left >= 6 && right >= 6 && gap - box.w >= 60), `${label} in ${gap}: ${left} and ${right}`);
    }
  }
});
