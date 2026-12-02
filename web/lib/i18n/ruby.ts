// Reading annotations inside lyric text: {base|reading}
//   Japanese furigana: {聖|きよ}し{夜|よ}     Chinese pinyin: {平安|píng'ān}{夜|yè}
// Self-contained.

export type RubySeg = { base: string; reading?: string };
const RUBY = /\{([^{}|]+)\|([^{}|]+)\}/g;

export function parseRuby(text: string): RubySeg[] {
  const out: RubySeg[] = [];
  let last = 0;
  for (const m of text.matchAll(RUBY)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ base: text.slice(last, i) });
    out.push({ base: m[1], reading: m[2] });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ base: text.slice(last) });
  return out;
}

export const hasRuby = (text: string) => /\{[^{}|]+\|[^{}|]+\}/.test(text);
/** Text as written (annotations removed). */
export const stripRuby = (text: string) => text.replace(RUBY, '$1');
/** Text as read aloud (annotations replace their base). */
export const readingOf = (text: string) => text.replace(RUBY, '$2');
/** Only the annotated readings, space-separated (used for Chinese pinyin lines). */
export const readingsOnly = (text: string) => parseRuby(text).map(s => s.reading ?? s.base.replace(/[㐀-鿿]/g, '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
