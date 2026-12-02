import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineAt, parseLrc, toLrc } from '../lib/lyrics.ts';

test('enhanced LRC gives per-syllable timing with trailing end tag', () => {
  const [l] = parseLrc('[00:12.00]<00:12.00>Si-<00:12.40>lent <00:12.80>night<00:13.60>');
  assert.deepEqual(l.syllables.map(s => [s.text, s.start, s.end, s.space]), [
    ['Si-', 12, 12.4, false], ['lent', 12.4, 12.8, true], ['night', 12.8, 13.6, false],
  ]);
  assert.equal(l.start, 12);
  assert.equal(l.end, 13.6);
});

test('plain LRC spreads words evenly up to the next line and sorts lines', () => {
  const lines = parseLrc('[ar:someone]\n[00:10.00]c d\n[00:04.00]주 은혜 놀라워\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].start, 4);
  assert.deepEqual(lines[0].syllables.map(s => s.start), [4, 6, 8]);
  assert.equal(lines[0].syllables[2].end, 10);
});

test('plain LRC caps spread at 8s when the next line is far away', () => {
  const [l] = parseLrc('[00:00.00]a b\n[01:00.00]c');
  assert.equal(l.end, 8);
});

test('lineAt binary search', () => {
  const lines = parseLrc('[00:01.00]a\n[00:05.00]b\n[00:09.00]c');
  assert.equal(lineAt(lines, 0.5), -1);
  assert.equal(lineAt(lines, 1), 0);
  assert.equal(lineAt(lines, 8.99), 1);
  assert.equal(lineAt(lines, 100), 2);
});

test('toLrc round-trips', () => {
  const src = '[00:12.00]<00:12.00>Si-<00:12.40>lent <00:12.80>night<00:13.60>';
  assert.deepEqual(parseLrc(toLrc(parseLrc(src))), parseLrc(src));
});
