import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLocalRequest } from './guard.ts';

test('only this machine, by a local name, from a local page', () => {
  assert.ok(isLocalRequest('localhost:7630', undefined));
  assert.ok(isLocalRequest('127.0.0.1:7630', 'http://localhost:7631'));
  assert.ok(!isLocalRequest('evil.com:7630', undefined));
  assert.ok(!isLocalRequest('192.168.1.5:7630', undefined));
  assert.ok(!isLocalRequest('localhost:7630', 'http://evil.com'));
  assert.ok(!isLocalRequest('localhost:7630', 'null'));
  assert.ok(!isLocalRequest(undefined, undefined));
});
