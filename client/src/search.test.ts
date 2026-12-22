import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchTree } from './search.ts';

const flow = (id: string, title: string, folder: string | null, steps: string[]) =>
  ({ id, title, description: '', folder, steps: steps.map((t, i) => ({ id: `s${i}`, title: t })) });
const tree = [
  { project: 'Digital_Employee', folders: ['Security', 'Empty'], flows: [flow('cve', 'CVE lookup', 'Security', ['Check cache', '寫入快取']), flow('chat', 'Chat', null, ['Send'])] },
  { project: 'shop', folders: [], flows: [flow('pay', 'Pay', null, ['Check stock'])] },
];
const ids = (q: string) => searchTree(tree, q).flatMap((p) => p.flows.map((f) => f.id));

test('no query shows everything, empty folders too', () => {
  assert.deepEqual(ids(' '), ['cve', 'chat', 'pay']);
  assert.deepEqual(searchTree(tree, '')[0]!.folders, ['Security', 'Empty']);
});

test('project, folder, flow and step names all match, in any mix', () => {
  assert.deepEqual(ids('digital'), ['cve', 'chat']);
  assert.deepEqual(ids('security'), ['cve']);
  assert.deepEqual(ids('CHECK'), ['cve', 'pay']);
  assert.deepEqual(ids('digital check'), ['cve']);
  assert.deepEqual(searchTree(tree, '快取')[0]!.flows[0]!.hits.map((s) => s.title), ['寫入快取']);
  assert.deepEqual(ids('nothing'), []);
});
