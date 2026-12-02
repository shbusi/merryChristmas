// "How do I say this?" line under lyrics, per language. Self-contained.
import { kanaToRomaji } from './kana.ts';
import { readingOf, readingsOnly, hasRuby, stripRuby } from './ruby.ts';
import { romanizeKo } from './romanize.ts';

/** Languages whose script a non-reader can't sound out: these get a pronunciation line. */
export const NEEDS_PRON = new Set(['ko', 'ja', 'zh-Hant', 'zh-Hans']);

export function pronounce(text: string, lang: string): string | null {
  if (!NEEDS_PRON.has(lang)) return null;
  if (lang === 'ko') return romanizeKo(stripRuby(text));
  if (lang === 'ja') return kanaToRomaji(readingOf(text)).replace(/\s+/g, ' ').trim();
  return hasRuby(text) ? readingsOnly(text) : null; // Chinese: pinyin only where annotated
}
