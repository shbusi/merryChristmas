import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMAIL_RE, safeNext } from '../lib/auth-rules.ts';

test('post-login redirect only allows same-site paths', () => {
  assert.equal(safeNext('/pricing'), '/pricing');
  assert.equal(safeNext('/account?join=abc'), '/account?join=abc');
  assert.equal(safeNext('//evil.example'), '/account');
  assert.equal(safeNext('https://evil.example'), '/account');
  assert.equal(safeNext('/\\evil'), '/account');
  assert.equal(safeNext(undefined), '/account');
});

test('email shape', () => {
  assert.ok(EMAIL_RE.test('grace@example.com'));
  assert.ok(!EMAIL_RE.test('grace@example'));
  assert.ok(!EMAIL_RE.test('a b@example.com'));
});
