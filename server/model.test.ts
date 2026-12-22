import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from './errors.ts';
import { parseFlow } from './model.ts';

const node = (id: string, kind = 'step') => ({ id, title: id, kind });
const problems = (nodes: object[], edges: object[]) => {
  try {
    parseFlow({ id: 'f', title: 'F', nodes, edges });
    return '';
  } catch (err) {
    assert.ok(err instanceof AppError);
    return err.message;
  }
};

test('a valid flow passes', () => {
  assert.equal(problems(
    [node('a'), node('ok', 'decision'), node('b', 'end'), node('c', 'end'), node('db', 'source')],
    [{ from: 'a', to: 'ok' }, { from: 'ok', to: 'b', label: 'Yes' }, { from: 'ok', to: 'c', label: 'No' },
      { from: 'a', to: 'db', type: 'reads' }],
  ), '');
});

test('each mistake is named', () => {
  assert.match(problems([node('a'), node('a')], []), /duplicate node id "a"/);
  assert.match(problems([node('a')], [{ from: 'a', to: 'x' }]), /no node "x"/);
  assert.match(problems([node('d', 'decision'), node('a'), node('b')],
    [{ from: 'd', to: 'a', label: 'Yes' }, { from: 'd', to: 'b' }]), /every branch out of decision "d"/);
  assert.match(problems([node('a'), node('db', 'source')], [{ from: 'a', to: 'db' }]), /use type reads or writes/);
  assert.match(problems([node('a'), node('b'), node('c')], [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }]), /label all but one/);
});
