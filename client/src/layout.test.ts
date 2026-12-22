import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFlow } from '../../server/model.ts';
import { numberSteps } from '../../server/order.ts';
import { layoutFlow, overlaps } from './layout.ts';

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

test('steps are numbered along the main path', () => {
  assert.deepEqual(numberSteps(flow), { validate: 1, record: 2, cache: 3, query: 4, merge: 5, store: 6, json: 7 });
});

test('a loop body does not become the main path', () => {
  const loop = parseFlow({
    id: 'loop', title: 'Loop',
    nodes: [{ id: 'more', title: 'More?', kind: 'decision' }, { id: 'a', title: 'a' }, { id: 'b', title: 'b' }, { id: 'c', title: 'c' }, { id: 'done', title: 'done', kind: 'end' }],
    edges: [{ from: 'more', to: 'a', label: 'Yes' }, { from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'more' }, { from: 'more', to: 'done', label: 'No' }],
  });
  assert.deepEqual(numberSteps(loop), { done: 1, a: 2, b: 3, c: 4 });
});

test('the path runs right, turns down, and runs back', () => {
  const { boxes } = layoutFlow(flow);
  const at = (id: string) => boxes.get(id)!;
  assert.ok(at('validate').x < at('record').x && at('cache').x < at('fresh').x);
  assert.equal(at('query').x, at('fresh').x);
  assert.ok(at('query').y > at('fresh').y);
  assert.ok(at('merge').x < at('query').x && at('json').x < at('store').x);
  assert.equal(at('bad').x, at('validate').x);
});

test('no box, arrow or label runs over another box', () => {
  const { boxes, arrows } = layoutFlow(flow);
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
