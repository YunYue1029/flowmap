import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchTree } from './search.ts';

const flow = (id: string, title: string, steps: string[]) =>
  ({ id, title, description: '', steps: steps.map((t, i) => ({ id: `s${i}`, title: t })) });
const tree = [
  { project: 'Digital_Employee', flows: [flow('cve', 'CVE lookup', ['Check cache', '寫入快取']), flow('chat', 'Chat', ['Send'])] },
  { project: 'shop', flows: [flow('pay', 'Pay', ['Check stock'])] },
];
const ids = (q: string) => searchTree(tree, q).flatMap((p) => p.flows.map((f) => f.id));

test('no query shows everything', () => {
  assert.deepEqual(ids(' '), ['cve', 'chat', 'pay']);
});

test('project, flow and step names all match, in any mix', () => {
  assert.deepEqual(ids('digital'), ['cve', 'chat']);
  assert.deepEqual(ids('CHECK'), ['cve', 'pay']);
  assert.deepEqual(ids('digital check'), ['cve']);
  assert.deepEqual(searchTree(tree, '快取')[0]!.flows[0]!.hits.map((s) => s.title), ['寫入快取']);
  assert.deepEqual(ids('nothing'), []);
});
