import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nestFlows } from './nest.ts';
import type { Nested } from './nest.ts';

const flow = (id: string, uses: string[] = [], folder: string | null = null) =>
  ({ id, title: id, description: '', folder, steps: uses.map((u, i) => ({ id: `s${i}`, title: u, subflow: u.includes('/') ? u : `App/${u}` })) });
type F = ReturnType<typeof flow>;
const show = (list: Nested<F>[]): string => list.map((n) => n.flow.id + (n.children.length ? `(${show(n.children)})` : '')).join(' ');

test('sub-flows go under every flow that uses them, in step order', () => {
  assert.equal(show(nestFlows('App', [flow('a', ['c', 'b', 'c']), flow('b', ['d']), flow('c'), flow('d'), flow('e', ['d'])])), 'a(c b(d)) e(d)');
});

test('a flow of another project is not pulled in', () => {
  assert.equal(show(nestFlows('App', [flow('a', ['Tools/b']), flow('b')])), 'a b');
});

test('a sub-flow follows its main flow into a folder, unless it has its own', () => {
  assert.equal(show(nestFlows('App', [flow('a', ['b', 'c'], 'X'), flow('b'), flow('c', [], 'Y')])), 'a(b) c');
});

test('flows that lead to each other are all still shown', () => {
  assert.equal(show(nestFlows('App', [flow('a', ['b']), flow('b', ['a'])])), 'a(b)');
});
