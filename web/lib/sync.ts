// Tap-to-sync: turn plain lyrics + the moments a creator tapped into syllable-timed lyrics.
// Pure (tested); self-contained apart from the lyric types.
import type { LyricLine } from './lyrics.ts';

export type Unit = { text: string; space: boolean };

// Scripts where one written character is (roughly) one sung syllable.
const PER_CHAR = /[ᄀ-ᇿ぀-ヿ㄰-㆏㐀-䶿一-鿿가-힯豈-﫿]/;
const SMALL_KANA = /[ゃゅょぁぃぅぇぉゎっャュョァィゥェォヮッー]/;

/**
 * Split one lyric line into the units a singer taps.
 *   "A-maz-ing grace"  → A- | maz- | ing | grace      (hyphens mark syllables in Latin scripts)
 *   "고요한 밤"          → 고 | 요 | 한 | 밤            (one character per syllable)
 *   "きよし この{夜|よる}" → き | よ | し | こ | の | {夜|よる}   (ruby groups stay whole; small kana join)
 */
export function splitUnits(line: string): Unit[] {
  const out: Unit[] = [];
  const words = line.trim().split(/\s+/).filter(Boolean);
  for (const word of words) {
    if (!/[\p{L}\p{N}]/u.test(word) && out.length) { out[out.length - 1].text += ` ${word}`; continue } // a lone dash or mark
    const parts: string[] = [];
    // ruby groups {base|reading} are atomic; everything else is examined character by character
    for (const chunk of word.split(/(\{[^{}|]+\|[^{}]+\})/).filter(Boolean)) {
      if (chunk.startsWith('{')) { parts.push(chunk); continue }
      let cur = '';
      for (const ch of chunk) {
        if (PER_CHAR.test(ch) && !SMALL_KANA.test(ch)) { if (cur) parts.push(cur); cur = ch; }
        else if (ch === '-' && cur && !PER_CHAR.test(cur.at(-1)!)) { parts.push(cur + '-'); cur = '' }
        else cur += ch; // letters, punctuation, small kana: stay with the current unit
      }
      if (cur) parts.push(cur);
    }
    // leading punctuation-only pieces join the next unit, trailing ones the previous
    const merged: string[] = [];
    let carry = '';
    for (const p of parts) {
      if (!/[\p{L}\p{N}]/u.test(p)) { if (merged.length) merged[merged.length - 1] += p; else carry += p; continue }
      merged.push(carry + p); carry = '';
    }
    if (carry) merged.push(carry);
    merged.forEach((text, i) => out.push({ text, space: i === merged.length - 1 }));
  }
  if (out.length) out[out.length - 1].space = false;
  return out;
}

export const splitLyrics = (text: string): Unit[][] => text.split(/\r?\n/).map(splitUnits).filter(l => l.length > 0);

const MAX_HOLD = 4; // seconds a last syllable is held when nobody marked the line's end

/**
 * Build timed lines. taps[i][j] = when unit j of line i starts; ends[i] = optional explicit end of line i.
 * Only fully tapped lines are returned. Times are clamped to be non-decreasing.
 */
export function buildTimed(lines: Unit[][], taps: number[][], ends: (number | undefined)[] = [], durationSec?: number): LyricLine[] {
  const out: LyricLine[] = [];
  let floor = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = taps[i];
    if (!t || t.length < lines[i].length) break;
    const starts = t.slice(0, lines[i].length).map(x => (floor = Math.max(floor, round(x))));
    const nextStart = taps[i + 1]?.[0];
    const last = starts.at(-1)!;
    let end = ends[i] ?? Math.min(nextStart ?? durationSec ?? last + MAX_HOLD, last + MAX_HOLD);
    end = Math.max(round(end), last + 0.05);
    if (nextStart !== undefined) end = Math.min(end, Math.max(round(nextStart), last + 0.05));
    out.push({
      start: starts[0], end,
      syllables: lines[i].map((u, j) => ({ text: u.text, space: u.space, start: starts[j], end: j + 1 < starts.length ? Math.max(starts[j + 1], starts[j] + 0.01) : end })),
    });
  }
  return out;
}
const round = (n: number) => Math.round(n * 100) / 100;

/** Shift every tap by a constant (people tap a little late; negative = earlier). */
export const shiftTaps = (taps: number[][], by: number) => taps.map(l => l.map(x => Math.max(0, x + by)));
