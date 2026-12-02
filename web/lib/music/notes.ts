// Melody notes, note names, key estimation, key recommendation and sing-along scoring. Pure.

export type Note = { t: number; d: number; midi: number }; // start (s), duration (s), MIDI number at key 0
export type Notation = 'none' | 'solfege' | 'number' | 'letter';

/** Turn a frame-wise pitch track into notes (median-smoothed, quantized to semitones). */
export function segmentNotes(midi: Float32Array, hopSec: number, minDur = 0.08): Note[] {
  const n = midi.length;
  const sm = new Float32Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {               // 5-frame median, ignoring unvoiced frames
    const w: number[] = [];
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (!Number.isNaN(midi[j])) w.push(midi[j]);
    if (!Number.isNaN(midi[i]) && w.length >= 3) { w.sort((a, b) => a - b); sm[i] = w[w.length >> 1] }
  }
  const out: Note[] = [];
  let start = -1, cur = NaN;
  const flush = (end: number) => {
    if (start >= 0 && (end - start) * hopSec >= minDur) out.push({ t: +(start * hopSec).toFixed(3), d: +((end - start) * hopSec).toFixed(3), midi: Math.round(cur) });
    start = -1;
  };
  for (let i = 0; i <= n; i++) {
    const v = i < n ? sm[i] : NaN;
    if (Number.isNaN(v)) { flush(i); continue }
    if (start < 0) { start = i; cur = v; continue }
    if (Math.abs(v - cur) > 0.6) { flush(i); start = i; cur = v }
    else cur = cur + (v - cur) * 0.1;          // follow slow drift (vibrato / scoops)
  }
  return out;
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function corr(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** Krumhansl–Schmuckler key finding on duration-weighted pitch classes. Returns the major tonic for solfège (minor → relative major). */
export function estimateKey(notes: Note[]): { tonic: number; mode: 'major' | 'minor'; doPc: number } {
  const h = new Array(12).fill(0);
  for (const n of notes) h[((n.midi % 12) + 12) % 12] += n.d;
  let best = { tonic: 0, mode: 'major' as 'major' | 'minor', r: -2 };
  for (let k = 0; k < 12; k++) {
    const rot = (p: number[]) => p.map((_, i) => p[(i - k + 12) % 12]);
    const rM = corr(h, rot(MAJOR)), rm = corr(h, rot(MINOR));
    if (rM > best.r) best = { tonic: k, mode: 'major', r: rM };
    if (rm > best.r) best = { tonic: k, mode: 'minor', r: rm };
  }
  return { tonic: best.tonic, mode: best.mode, doPc: best.mode === 'major' ? best.tonic : (best.tonic + 3) % 12 };
}

const LETTERS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// scale degree (semitones above do) → index into the 7 names; null = chromatic
const DEGREE: (number | null)[] = [0, null, 1, null, 2, 3, null, 4, null, 5, null, 6];
export const SOLFEGE: Record<string, string[]> = {
  ko: ['도', '레', '미', '파', '솔', '라', '시'],
  ja: ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'],
  en: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti'],
  latin: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'],
};
const solfegeFor = (locale: string) => SOLFEGE[locale] ?? (['es', 'pt-BR', 'vi', 'id', 'fil'].includes(locale) ? SOLFEGE.latin : SOLFEGE.en);

/** Label for a sounding MIDI note. Movable-do solfège and numbered notation are relative to `doPc` (already transposed). */
export function noteLabel(midi: number, notation: Notation, doPc: number, locale = 'en'): string {
  if (notation === 'none') return '';
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  if (notation === 'letter') return LETTERS[pc];
  const rel = (pc - doPc + 12) % 12;
  const deg = DEGREE[rel];
  const lower = deg === null ? DEGREE[(rel + 11) % 12]! : deg; // chromatic: sharpened lower degree
  if (notation === 'number') return (deg === null ? '♯' : '') + String(lower + 1);
  const name = solfegeFor(locale)[lower];
  return deg === null ? `${name}♯` : name;
}

export function melodyRange(notes: Note[]): { lo: number; hi: number } | null {
  if (!notes.length) return null;
  let lo = Infinity, hi = -Infinity;
  for (const n of notes) { lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi) }
  return { lo, hi };
}

/**
 * Best key shift (−6..+6) for a singer whose comfortable range is [userLo, userHi].
 * Singers may sit an octave below/above the written melody (men/women), so octave is part of the answer.
 */
export function recommendKey(mel: { lo: number; hi: number }, user: { lo: number; hi: number }, keys: number[] = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]) {
  let best = { key: 0, octave: 0, outside: Infinity, score: Infinity };
  const userMid = (user.lo + user.hi) / 2;
  for (const octave of [0, -12, 12]) {
    for (const key of keys) {
      const lo = mel.lo + key + octave, hi = mel.hi + key + octave;
      const outside = Math.max(0, user.lo - lo) + Math.max(0, hi - user.hi);
      const score = outside * 10 + Math.abs((lo + hi) / 2 - userMid) * 0.5 + Math.abs(key) * 0.3 + (octave ? 0.8 : 0);
      if (score < best.score) best = { key, octave, outside, score };
    }
  }
  return { key: best.key, octave: best.octave, fits: best.outside === 0, outside: best.outside };
}

/** The melody note sounding at time t (key 0), if any. */
export function noteAt(notes: Note[], t: number): Note | null {
  let lo = 0, hi = notes.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (notes[m].t <= t) { ans = m; lo = m + 1 } else hi = m - 1 }
  return ans >= 0 && t < notes[ans].t + notes[ans].d ? notes[ans] : null;
}

/** Pitch-class distance in semitones (octave-insensitive), 0..6. */
export const pcDistance = (a: number, b: number) => { const d = Math.abs(((a - b) % 12 + 12) % 12); return Math.min(d, 12 - d) };

/**
 * Share of sung samples that matched the target note (±tol semitones, any octave) within [from, to).
 * Samples where no note is written or the singer was silent don't count. null = too little singing to judge.
 */
export function accuracy(samples: { t: number; midi: number }[], notes: Note[], key: number, from: number, to: number, tol = 0.6): number | null {
  let hit = 0, total = 0;
  for (const s of samples) {
    if (s.t < from || s.t >= to || !Number.isFinite(s.midi)) continue;
    const n = noteAt(notes, s.t);
    if (!n) continue;
    total++;
    if (pcDistance(s.midi, n.midi + key) <= tol) hit++;
  }
  return total >= 8 ? hit / total : null;
}

/** Fold a sung pitch to the octave nearest the target, for drawing on the pitch roll. */
export const foldToward = (sung: number, target: number) => sung + 12 * Math.round((target - sung) / 12);
