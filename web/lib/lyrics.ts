// Syllable-timed lyrics. Times are seconds from the start of the MR file.
// Self-contained (no local imports) so node --test can load it directly.

export type Syllable = { text: string; start: number; end: number; space: boolean };
export type LyricLine = { start: number; end: number; syllables: Syllable[] };

const LINE_TAG = /^\[(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)\](.*)$/;
const WORD_TAG = /<(\d{1,3}):(\d{1,2}(?:\.\d{1,3})?)>/g;
const MAX_EVEN_SPREAD = 8; // seconds; plain LRC lines longer than this don't stretch syllables

const secs = (m: string, s: string) => Number(m) * 60 + Number(s);

/**
 * Parse LRC or Enhanced LRC.
 *   [00:12.00]Silent night               → words spread evenly until the next line
 *   [00:12.00]<00:12.00>Si-<00:12.40>lent <00:12.80>night<00:13.60>
 *                                         → per-syllable timing (trailing tag = end)
 */
export function parseLrc(src: string, durationSec?: number): LyricLine[] {
  type Raw = { start: number; body: string };
  const raws: Raw[] = [];
  for (const rawLine of src.split(/\r?\n/)) {
    const m = LINE_TAG.exec(rawLine.trim());
    if (!m) continue;
    const body = m[3];
    if (!body.trim()) continue;
    raws.push({ start: secs(m[1], m[2]), body });
  }
  raws.sort((a, b) => a.start - b.start);

  return raws.map((raw, i) => {
    const nextStart = raws[i + 1]?.start ?? durationSec ?? raw.start + 4;
    const syllables = raw.body.includes('<')
      ? enhanced(raw.start, raw.body, nextStart)
      : evenly(raw.start, raw.body, Math.min(nextStart, raw.start + MAX_EVEN_SPREAD));
    return { start: syllables[0]?.start ?? raw.start, end: syllables.at(-1)?.end ?? raw.start, syllables };
  }).filter(l => l.syllables.length > 0);
}

function enhanced(lineStart: number, body: string, nextStart: number): Syllable[] {
  const stamps: { at: number; idx: number; len: number }[] = [];
  for (const m of body.matchAll(WORD_TAG)) stamps.push({ at: secs(m[1], m[2]), idx: m.index ?? 0, len: m[0].length });
  const out: Syllable[] = [];
  const lead = body.slice(0, stamps[0]?.idx ?? body.length);
  if (lead.trim()) out.push(mk(lead, lineStart, stamps[0]?.at ?? nextStart));
  stamps.forEach((s, k) => {
    const text = body.slice(s.idx + s.len, stamps[k + 1]?.idx ?? body.length);
    if (!text.trim()) return; // empty segment = end marker for previous syllable
    out.push(mk(text, s.at, stamps[k + 1]?.at ?? nextStart));
  });
  return out;
}

function evenly(start: number, body: string, end: number): Syllable[] {
  const words = body.trim().split(/\s+/);
  const step = Math.max(0.05, (end - start) / words.length);
  return words.map((w, i) => ({ text: w, start: r3(start + i * step), end: r3(start + (i + 1) * step), space: true }));
}

function mk(text: string, start: number, end: number): Syllable {
  return { text: text.trim(), start: r3(start), end: r3(Math.max(end, start + 0.05)), space: /\s$/.test(text) };
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Index of the line being sung at time t (last line whose start <= t), or -1 before the first. */
export function lineAt(lines: LyricLine[], t: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) { ans = mid; lo = mid + 1 } else hi = mid - 1;
  }
  return ans;
}

/** Serialize timed lyrics back to Enhanced LRC (used when exporting a song). */
export function toLrc(lines: LyricLine[]): string {
  const ts = (t: number) => {
    const m = Math.floor(t / 60);
    const s = (t - m * 60).toFixed(2).padStart(5, '0');
    return `${String(m).padStart(2, '0')}:${s}`;
  };
  return lines.map(l => `[${ts(l.start)}]` + l.syllables.map(s => `<${ts(s.start)}>${s.text}${s.space ? ' ' : ''}`).join('') + `<${ts(l.end)}>`).join('\n');
}
