import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProjectTree } from '../../server/flows.ts';
import { subflowOf, usedIn, withLinks } from './links.ts';

const flow = (id: string, steps: ProjectTree['flows'][number]['steps']) => ({ id, title: id.toUpperCase(), description: '', folder: null, steps });
const tree: ProjectTree[] = [
  { project: 'App', folders: [], flows: [flow('report', [{ id: 'search', title: 'Search', subflow: 'Tools/cve-search' }, { id: 'later', title: 'Later', subflow: 'App/not-drawn' }])] },
  { project: 'Tools', folders: [], flows: [flow('cve-search', [{ id: 'fetch', title: 'Fetch' }])] },
];

test('a step leads to its sub-flow in another project, and back', () => {
  assert.deepEqual(subflowOf(tree, 'App', 'report', 'search'), { title: 'CVE-SEARCH', href: '#/Tools/cve-search' });
  assert.deepEqual(usedIn(tree, 'Tools', 'cve-search'), [{ title: 'REPORT', href: '#/App/report/search' }]);
  assert.equal(subflowOf(tree, 'App', 'report', 'later'), null);
});

test('only references to something that exists become links', () => {
  assert.deepEqual(withLinks(tree, '見 Tools/cve-search。或 Tools/cve-search/fetch, not src/main.py'), [
    '見 ', { title: 'CVE-SEARCH', href: '#/Tools/cve-search' }, '。或 ', { title: 'Fetch', href: '#/Tools/cve-search/fetch' }, ', not ', 'src/main', '.py',
  ]);
});
