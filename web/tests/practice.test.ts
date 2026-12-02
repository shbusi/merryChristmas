import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanItems, streak, summarize, validDay, type PracticeRecord } from '../lib/practice.ts';

const rec = (day: string, songId: string, seconds: number, scores: number[] = []): PracticeRecord =>
  ({ userId: 'u', day, songId, seconds, scoreSum: scores.reduce((a, b) => a + b, 0), scoreN: scores.length, best: scores.length ? Math.max(...scores) : 0 });

test('validDay accepts only a real date within a day of the server', () => {
  const now = new Date('2026-12-02T23:30:00Z');
  assert.equal(validDay('2026-12-02', now), '2026-12-02');
  assert.equal(validDay('2026-12-03', now), '2026-12-03'); // ahead of UTC
  assert.equal(validDay('2026-12-01', now), '2026-12-01'); // behind UTC
  assert.equal(validDay('2026-11-20', now), null);
  assert.equal(validDay('2026-13-40', now), null);
  assert.equal(validDay('yesterday', now), null);
  assert.equal(validDay(20261202, now), null);
});

test('streak counts consecutive days and survives until the end of today', () => {
  assert.equal(streak(['2026-12-02', '2026-12-01', '2026-11-30'], '2026-12-02'), 3);
  assert.equal(streak(['2026-12-01', '2026-11-30'], '2026-12-02'), 2); // not sung yet today
  assert.equal(streak(['2026-11-30'], '2026-12-02'), 0);
  assert.equal(streak([], '2026-12-02'), 0);
  assert.equal(streak(['2026-03-01', '2026-02-28'], '2026-03-01'), 2); // month boundary
});

test('summarize totals months, fills 14 days and compares recent accuracy with earlier', () => {
  const rows = [
    rec('2026-12-02', 'a', 300, [0.8, 0.9]),
    rec('2026-12-01', 'a', 120, [0.7]),
    rec('2026-11-10', 'a', 600, [0.5, 0.5]),
    rec('2026-11-30', 'b', 60),
  ];
  const s = summarize(rows, '2026-12-02');
  assert.equal(s.streak, 3);
  assert.equal(s.days, 4);
  assert.equal(s.thisMonthSec, 420);
  assert.equal(s.lastMonthSec, 660);
  assert.equal(s.last14.length, 14);
  assert.deepEqual(s.last14.at(-1), { day: '2026-12-02', seconds: 300 });
  assert.equal(s.last14[0].day, '2026-11-19');
  const a = s.songs[0];
  assert.equal(a.songId, 'a');
  assert.equal(a.seconds, 1020);
  assert.ok(Math.abs(a.recent! - 0.8) < 1e-9);
  assert.equal(a.earlier, 0.5);
  assert.equal(a.best, 0.9);
  const b = s.songs[1];
  assert.equal(b.avg, null); // never sung with the mic on
  assert.equal(b.best, null);
});

test('cleanItems drops unknown songs, clamps keys and trims notes', () => {
  const songs: Record<string, { keys: number[] }> = { a: { keys: [-2, -1, 0, 1, 2] }, b: { keys: [0] } };
  const out = cleanItems([
    { songId: 'a', key: 2, note: '  from   verse 2 ' },
    { songId: 'a', key: 5 },
    { songId: 'zzz', key: 0 },
    { songId: 'b', key: 'x', note: '' },
    null,
  ], id => songs[id]);
  assert.deepEqual(out, [{ songId: 'a', key: 2, note: 'from verse 2' }, { songId: 'a', key: 0 }, { songId: 'b', key: 0 }]);
  assert.deepEqual(cleanItems('nope', id => songs[id]), []);
  assert.equal(cleanItems(Array.from({ length: 50 }, () => ({ songId: 'b', key: 0 })), id => songs[id]).length, 30);
});
