// The hymn library (content/hymns, imported from the Open Hymnal Project) must stay singable:
// every verse walks the whole melody once, in order, and every subtitle file matches line for line.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

type Hymn = { id: string; ko: string; title: string; length: number; qsec: number; intro: [number, number];
  voices: Record<'S' | 'A' | 'T' | 'B', [number, number, number, number][]>; verses: [string, number, number, number][][][] };
const DIR = path.join(process.cwd(), 'content', 'hymns');
const catalog: { id: string; source: string; ko: string }[] = JSON.parse(fs.readFileSync(path.join(DIR, '_catalog.json'), 'utf8'));
const hymns: Hymn[] = catalog.map(c => JSON.parse(fs.readFileSync(path.join(DIR, `${c.id}.json`), 'utf8')));

test('every catalogued hymn was imported with four voices', () => {
  assert.ok(hymns.length >= 60);
  assert.equal(new Set(catalog.map(c => c.id)).size, catalog.length);
  for (const h of hymns) {
    for (const v of ['S', 'A', 'T', 'B'] as const) assert.ok(h.voices[v].length > 8, `${h.id} ${v}`);
    assert.ok(h.qsec > 0.2 && h.qsec < 1.5, `${h.id} tempo`);
    assert.ok(h.intro[1] > h.intro[0] && h.intro[1] <= h.length + 1e-6, `${h.id} intro`);
    for (const [t, d, midi] of h.voices.S) assert.ok(d > 0 && t >= 0 && midi >= 55 && midi <= 81, `${h.id} melody note`);
  }
});

test('each verse sings every melody note exactly once, in order', () => {
  for (const h of hymns) {
    assert.ok(h.verses.length >= 1 && h.verses.length <= 5, h.id);
    for (const [vi, lines] of h.verses.entries()) {
      let next = 0;
      for (const line of lines) {
        assert.ok(line.length > 0, `${h.id} empty line`);
        for (const [text, , a, b] of line) {
          assert.ok(text.trim().length > 0, `${h.id} blank syllable`);
          assert.equal(a, next, `${h.id} verse ${vi + 1} skips or repeats a note at "${text}"`);
          assert.ok(b >= a);
          next = b + 1;
        }
      }
      assert.equal(next, h.voices.S.length, `${h.id} verse ${vi + 1} leaves notes unsung`);
      assert.equal(lines.length, h.verses[0].length, `${h.id} verse ${vi + 1} line count`);
    }
  }
});

test('Korean subtitles match the sung lines one for one', () => {
  for (const h of hymns) {
    const file = path.join(process.cwd(), 'content', 'tracks', h.id, 'ko.translation.txt');
    assert.ok(fs.existsSync(file), `${h.id} has no Korean subtitle file`);
    const [head, body] = fs.readFileSync(file, 'utf8').split(/^---$/m);
    assert.match(head, /^rights:\s*own$/m, h.id);
    assert.ok(head.includes(`title: ${h.ko}`), `${h.id} title`);
    const want = h.verses.reduce((n, v) => n + v.length, 0);
    assert.equal(body.trim().split('\n').filter(l => l.trim()).length, want, `${h.id} subtitle lines`);
  }
});

test('soul versions have a subtitle file that matches the hymn line for line', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'scripts', 'render_soul.py'), 'utf8');
  const ids: string[] = JSON.parse(/^SOUL = (\[.*\])$/m.exec(src)![1]);
  assert.ok(ids.length >= 3);
  const body = (id: string) => fs.readFileSync(path.join(process.cwd(), 'content', 'tracks', id, 'ko.translation.txt'), 'utf8').split(/^---$/m)[1];
  for (const id of ids) {
    const h = hymns.find(x => x.id === id);
    assert.ok(h, id);
    assert.equal((h as unknown as { meter: string }).meter, '4/4', `${id}: soul arrangement is 4/4 only`);
    assert.equal(body(`${id}-soul`), body(id), id);
  }
});
