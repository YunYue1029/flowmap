import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-'));
process.env.DATA_DIR = dir; // read when config loads, so before the import
const flows = await import('./flows.ts');
const { Positions } = await import('./positions.ts');
after(() => fs.rmSync(dir, { recursive: true }));

const flow = { id: 'pay', title: 'Pay', nodes: [{ id: 'check', title: 'Check' }] };
const moved = { check: { x: 40, y: -20 } };

test('positions outlive an agent saving the flow, and agents do not see them', () => {
  flows.saveFlow('shop', flow);
  assert.equal(flows.viewFlow('shop', 'pay').positions, null);
  flows.savePositions('shop', 'pay', moved);
  flows.saveFlow('shop', { ...flow, title: 'Pay again' });
  assert.deepEqual(flows.viewFlow('shop', 'pay').positions, moved);
  assert.ok(!('positions' in flows.getFlow('shop', 'pay')));
});

test('clearing them, or deleting the flow, leaves nothing behind', () => {
  flows.savePositions('shop', 'pay', null);
  assert.equal(flows.viewFlow('shop', 'pay').positions, null);
  flows.savePositions('shop', 'pay', moved);
  flows.deleteFlow('shop', 'pay');
  flows.saveFlow('shop', flow);
  assert.equal(flows.viewFlow('shop', 'pay').positions, null);
});

test('a flow that does not exist has no positions to save', () => {
  assert.throws(() => flows.savePositions('shop', 'nope', moved), /has no flow/);
  assert.throws(() => flows.savePositions('shop', '../pay', moved), /has no flow/);
});

test('only whole numbers within reach are positions', () => {
  for (const x of [0.5, 1e9, '1', null]) assert.ok(!Positions.safeParse({ check: { x, y: 0 } }).success);
});
