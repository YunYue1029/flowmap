import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-'));
process.env.DATA_DIR = dir; // read when config loads, so before the import
const flows = await import('./flows.ts');
after(() => fs.rmSync(dir, { recursive: true }));

const flow = { id: 'pay', title: 'Pay', nodes: [{ id: 'a', title: 'A' }] };
const shop = () => flows.getTree().find((p) => p.project === 'shop')!;

test('a flow keeps its folder when it is saved again, and when the folder is renamed', () => {
  flows.saveFlow('shop', flow);
  flows.createFolder('shop', 'Checkout');
  flows.moveFlow('shop', 'pay', 'Checkout');
  flows.saveFlow('shop', flow);
  assert.equal(shop().flows[0]!.folder, 'Checkout');
  flows.renameFolder('shop', 'Checkout', '結帳');
  assert.equal(shop().flows[0]!.folder, '結帳');
});

test('names are unique whatever their case, and cannot be blank', () => {
  flows.createFolder('shop', 'Search');
  assert.throws(() => flows.createFolder('shop', 'search'), /already a folder "Search"/);
  assert.throws(() => flows.createFolder('shop', '  '), /cannot be empty/);
  assert.equal(flows.renameFolder('shop', 'Search', 'SEARCH').name, 'SEARCH');
});

test('deleting a folder keeps its flows', () => {
  flows.deleteFolder('shop', '結帳');
  assert.equal(shop().flows[0]!.folder, null);
});

test('an agent can file a flow in a folder that does not exist yet', () => {
  flows.saveFlow('shop', flow, 'Billing');
  assert.ok(shop().folders.includes('Billing'));
  assert.equal(shop().flows[0]!.folder, 'Billing');
});
