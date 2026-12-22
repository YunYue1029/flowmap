import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flowmap-'));
process.env.DATA_DIR = dir; // read when config loads, so before the import
const flows = await import('./flows.ts');
after(() => fs.rmSync(dir, { recursive: true }));

const flow = { id: 'cve-lookup', title: 'CVE lookup', nodes: [{ id: 'query', title: 'Query', locations: [{ file: 'z/cve/lookup.py', symbol: 'query' }] }] };

test('the first flow creates the project, and its code is named from the project down', () => {
  flows.saveFlow('Digital_Employee', flow);
  const node = flows.getNode('Digital_Employee/cve-lookup/query');
  assert.equal(node.locations[0]!.path, 'Digital_Employee/z/cve/lookup.py');
});

test('another spelling of the same name is the same project', () => {
  assert.equal(flows.saveFlow('digital_employee', flow).saved, 'Digital_Employee/cve-lookup');
});

test('a path is refused, as a project and as a location', () => {
  for (const name of ['/Users/me/shop', '../shop', '..', '']) assert.throws(() => flows.saveFlow(name, flow), /not a project name/);
  for (const file of ['/Users/me/a.py', '../a.py', '~/a.py', 'C:\\a.py']) {
    assert.throws(() => flows.saveFlow('shop', { ...flow, nodes: [{ id: 'a', title: 'A', locations: [{ file }] }] }), /relative to the project root/);
  }
});
