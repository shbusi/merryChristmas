import { test } from 'node:test';
import assert from 'node:assert/strict';
import { yin, pitchTrack, hzToMidi, midiToHz } from '../lib/music/pitch.ts';
import { segmentNotes, estimateKey, noteLabel, recommendKey, accuracy, noteAt, melodyRange, foldToward } from '../lib/music/notes.ts';
import { parseMidi } from '../lib/music/midi.ts';

const SR = 16000;
function tone(midis: [number, number][], harmonics = true): Float32Array {
  const total = midis.reduce((a, [, d]) => a + d, 0);
  const out = new Float32Array(Math.round(total * SR));
  let i0 = 0;
  for (const [m, d] of midis) {
    const n = Math.round(d * SR), f = midiToHz(m);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      out[i0 + i] = m < 0 ? 0 : 0.5 * Math.sin(2 * Math.PI * f * t) + (harmonics ? 0.25 * Math.sin(4 * Math.PI * f * t) + 0.1 * Math.sin(6 * Math.PI * f * t) : 0);
    }
    i0 += n;
  }
  return out;
}

test('YIN finds f0 of pure and harmonic tones', () => {
  for (const m of [48, 57, 64, 69, 76]) {
    const f = yin(tone([[m, 0.2]]).subarray(0, 1024), SR);
    assert.ok(Math.abs(hzToMidi(f.hz) - m) < 0.1, `midi ${m} → ${hzToMidi(f.hz)}`);
    assert.ok(f.clarity > 0.8);
  }
  assert.equal(yin(new Float32Array(1024), SR).hz, 0); // silence
});

test('pitch track → notes', () => {
  const sig = tone([[67, 0.4], [-1, 0.15], [69, 0.3], [67, 0.25], [64, 0.6]]);
  const { hopSec, midi } = pitchTrack(sig, SR, 160, 1024);
  const notes = segmentNotes(midi, hopSec);
  assert.deepEqual(notes.map(n => n.midi), [67, 69, 67, 64]);
  assert.ok(Math.abs(notes[0].t - 0) < 0.05 && Math.abs(notes[3].d - 0.6) < 0.1, JSON.stringify(notes));
});

test('key estimation and labels', () => {
  const cMajor = [60, 62, 64, 65, 67, 69, 71, 72, 67, 64, 60].map((m, i) => ({ t: i, d: m === 60 || m === 67 ? 2 : 1, midi: m }));
  assert.deepEqual(estimateKey(cMajor), { tonic: 0, mode: 'major', doPc: 0 });
  const dMajor = cMajor.map(n => ({ ...n, midi: n.midi + 2 }));
  assert.equal(estimateKey(dMajor).doPc, 2);
  assert.equal(noteLabel(62, 'solfege', 2, 'ko'), '도');
  assert.equal(noteLabel(69, 'solfege', 2, 'ja'), 'ソ');
  assert.equal(noteLabel(71, 'number', 2), '6');
  assert.equal(noteLabel(66, 'letter', 2), 'F♯');
  assert.equal(noteLabel(63, 'solfege', 2, 'en'), 'Do♯');
  assert.equal(noteLabel(73, 'solfege', 2, 'es'), 'Si');
});

test('key recommendation', () => {
  // melody G3..E5 is too wide/high for a low voice; prefer the octave-down or a lower key
  const r = recommendKey({ lo: 60, hi: 72 }, { lo: 50, hi: 64 });
  assert.equal(r.fits, true);
  assert.equal(r.octave, -12);
  const s = recommendKey({ lo: 62, hi: 74 }, { lo: 57, hi: 70 });
  assert.deepEqual([s.key, s.octave, s.fits], [-4, 0, true]);
  const tight = recommendKey({ lo: 55, hi: 79 }, { lo: 60, hi: 70 });
  assert.equal(tight.fits, false);
  assert.deepEqual(melodyRange([{ t: 0, d: 1, midi: 60 }, { t: 1, d: 1, midi: 67 }]), { lo: 60, hi: 67 });
});

test('accuracy is octave-insensitive and ignores silence', () => {
  const notes = [{ t: 0, d: 1, midi: 60 }, { t: 1, d: 1, midi: 62 }];
  assert.equal(noteAt(notes, 1.5)?.midi, 62);
  assert.equal(noteAt(notes, 2.5), null);
  const sung = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.1, midi: i < 10 ? 48.2 : 61 })); // octave-down C, then C# against D
  assert.equal(accuracy(sung, notes, 0, 0, 2), 0.5);
  assert.equal(accuracy(sung.map(s => ({ ...s, midi: s.midi + 2 })), notes, 2, 0, 1), 1); // key +2
  assert.equal(accuracy(sung.slice(0, 3), notes, 0, 0, 2), null);
  assert.equal(foldToward(48, 61), 60);
});

test('MIDI file → top-voice notes with tempo', () => {
  // format 0, 480 ticks/quarter, tempo 120 bpm (500000 µs/q), C4 quarter, then E4+C4 chord half, then G4 quarter
  const ev = [
    0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
    0x00, 0x90, 60, 100, 0x83, 0x60, 0x80, 60, 0,
    0x00, 0x90, 64, 90, 0x00, 60, 80, 0x87, 0x40, 0x80, 64, 0, 0x00, 60, 0,
    0x00, 0x90, 67, 100, 0x83, 0x60, 0x80, 67, 0,
    0x00, 0xff, 0x2f, 0x00,
  ];
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
  const trk = [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ev.length, ...ev];
  const notes = parseMidi(new Uint8Array([...head, ...trk]));
  assert.deepEqual(notes, [{ t: 0, d: 0.5, midi: 60 }, { t: 0.5, d: 1, midi: 64 }, { t: 1.5, d: 0.5, midi: 67 }]);
  assert.throws(() => parseMidi(new Uint8Array([1, 2, 3])));
});
