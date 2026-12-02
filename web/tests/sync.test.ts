import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimed, shiftTaps, splitLyrics, splitUnits } from '../lib/sync.ts';
import { parseLrc, toLrc } from '../lib/lyrics.ts';

const texts = (line: string) => splitUnits(line).map(u => u.text + (u.space ? '_' : ''));

test('Latin lyrics split on spaces and hyphens', () => {
  assert.deepEqual(texts('A-maz-ing grace, how sweet'), ['A-', 'maz-', 'ing_', 'grace,_', 'how_', 'sweet']);
  assert.deepEqual(texts('  "Glo-ri-a!"  '), ['"Glo-', 'ri-', 'a!"']);
  assert.deepEqual(texts('rock-a-bye — baby'), ['rock-', 'a-', 'bye —_', 'baby']);
});

test('Korean, Chinese and Japanese split per character; ruby groups stay whole', () => {
  assert.deepEqual(texts('고요한 밤, 거룩한 밤'), ['고', '요', '한_', '밤,_', '거', '룩', '한_', '밤']);
  assert.deepEqual(texts('平安夜，圣善夜'), ['平', '安', '夜，', '圣', '善', '夜']);
  assert.deepEqual(texts('きよし この{夜|よる}'), ['き', 'よ', 'し_', 'こ', 'の', '{夜|よる}']);
  assert.deepEqual(texts('しゅくふく'), ['しゅ', 'く', 'ふ', 'く'], 'small kana join the syllable before');
});

test('blank lines are dropped', () => {
  assert.equal(splitLyrics('one two\n\n  \nthree').length, 2);
});

test('taps become Enhanced LRC that round-trips through the parser', () => {
  const lines = splitLyrics('Si-lent night\nHo-ly night');
  const taps = [[4, 4.5, 5.2], [8, 8.6, 9.4]];
  const timed = buildTimed(lines, taps, [6.5], 20);
  assert.equal(timed.length, 2);
  assert.deepEqual(timed[0].syllables.map(s => [s.text, s.start, s.end]), [['Si-', 4, 4.5], ['lent', 4.5, 5.2], ['night', 5.2, 6.5]]);
  assert.equal(timed[1].end, 13.4, 'unmarked last line holds at most 4s');
  const lrc = toLrc(timed);
  assert.match(lrc, /^\[00:04\.00\]<00:04\.00>Si-<00:04\.50>lent <00:05\.20>night<00:06\.50>$/m);
  const back = parseLrc(lrc, 20);
  assert.deepEqual(back.map(l => l.syllables.map(s => s.text)), [['Si-', 'lent', 'night'], ['Ho-', 'ly', 'night']]);
  assert.equal(back[0].syllables[1].space, true);
});

test('only fully tapped lines are kept; times never go backwards; a line ends before the next begins', () => {
  const lines = splitLyrics('a b\nc d\ne f');
  const timed = buildTimed(lines, [[1, 0.5], [2, 3], [9]], [10], 30);
  assert.equal(timed.length, 2, 'third line is half tapped');
  assert.deepEqual(timed[0].syllables.map(s => s.start), [1, 1]);
  assert.equal(timed[0].end, 2, 'explicit end after the next start is pulled back');
  assert.deepEqual(shiftTaps([[0.05, 1]], -0.1), [[0, 0.9]]);
});
