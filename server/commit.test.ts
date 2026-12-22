import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-'));
process.env.DATA_DIR = dir; // read when config loads, so before the import
const flows = await import('./flows.ts');
after(() => fs.rmSync(dir, { recursive: true }));

const flow = { id: 'pay', title: 'Pay', commit: 'cf6c426', nodes: [{ id: 'a', title: 'A' }] };
const commit = () => flows.getFlow('shop', 'pay').flow.commit;

test('changing one step keeps the old commit unless a new one is given', () => {
  flows.saveFlow('shop', flow);
  flows.updateNode('shop/pay/a', { title: 'B' });
  assert.equal(commit(), 'cf6c426');
  flows.updateNode('shop/pay/a', { title: 'C' }, '6460aed');
  assert.equal(commit(), '6460aed');
});

test('redrawing a flow without a commit leaves it unknown', () => {
  flows.saveFlow('shop', { ...flow, commit: undefined });
  assert.equal(commit(), undefined);
});

test('a branch name is not a commit', () => {
  assert.throws(() => flows.saveFlow('shop', { ...flow, commit: 'main' }), /commit hash/);
});
