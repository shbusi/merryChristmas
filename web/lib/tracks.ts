// Lyric tracks: one MR, many languages.
//  - the song's own lyrics (timed, language song.lang) are the "original" sing track
//  - extra "sing" tracks: singable lyrics in another language, with their own syllable timing
//  - "translation" tracks: one plain line per original line, shown under the sung line
// Self-contained apart from type imports.
import type { LyricLine } from './lyrics.ts';

export type TrackRights = 'pd' | 'own';
export type LyricTrack = {
  id: string;
  lang: string;
  kind: 'sing' | 'translation';
  title?: string;
  lyrics?: LyricLine[];   // sing
  lines?: string[];       // translation (aligned with the original's lines)
  rights: TrackRights;    // pd = translation itself is public domain; own = made by the uploader
  by: string;
  example?: boolean;
  createdAt: string;
};

type SongLike = { lang?: string; lyrics: LyricLine[]; title: string; titles?: Record<string, string>; tracks?: LyricTrack[] };

export const ORIGINAL = 'original';

/** Tracks a singer can sing along to (original first). Value = 'original' or a track id. */
export function singOptions(song: SongLike): { value: string; lang: string }[] {
  return [
    { value: ORIGINAL, lang: song.lang ?? 'en' },
    ...(song.tracks ?? []).filter(t => t.kind === 'sing' && t.lyrics?.length).map(t => ({ value: t.id, lang: t.lang })),
  ];
}

/** Languages that can appear as the second line (any track, translation or sing, plus the original). */
export function subOptions(song: SongLike): string[] {
  const langs = new Set<string>([song.lang ?? 'en']);
  for (const t of song.tracks ?? []) langs.add(t.lang);
  return [...langs];
}

export function mainLyrics(song: SongLike, choice: string | null | undefined): { lang: string; lyrics: LyricLine[] } {
  const t = choice && choice !== ORIGINAL ? song.tracks?.find(x => x.id === choice && x.kind === 'sing') : undefined;
  return t?.lyrics ? { lang: t.lang, lyrics: t.lyrics } : { lang: song.lang ?? 'en', lyrics: song.lyrics };
}

/** Plain text of every line in a language, aligned by line index (translation > sing > original). */
export function linesIn(song: SongLike, lang: string): string[] | null {
  const tr = song.tracks?.find(t => t.lang === lang && t.kind === 'translation' && t.lines?.length);
  if (tr?.lines) return tr.lines;
  const sing = song.tracks?.find(t => t.lang === lang && t.kind === 'sing' && t.lyrics?.length);
  if (sing?.lyrics) return sing.lyrics.map(lineText);
  if ((song.lang ?? 'en') === lang) return song.lyrics.map(lineText);
  return null;
}

export const lineText = (l: LyricLine) => l.syllables.map(s => s.text + (s.space ? ' ' : '')).join('').trim();

/** Title in the reader's language when a track provides one. */
export const titleIn = (song: SongLike, lang: string) => song.titles?.[lang] ?? song.title;

/**
 * Re-time a singable translation onto an existing melody: the new text must have exactly as
 * many syllables per line as the timed line (Hangul: one per character; others: split on spaces and '-').
 */
export function retime(timed: LyricLine[], lines: string[], lang: string): LyricLine[] {
  if (lines.length !== timed.length) throw new Error(`line count ${lines.length} ≠ ${timed.length}`);
  return timed.map((tl, i) => {
    const syl = splitSyllables(lines[i], lang);
    if (syl.length !== tl.syllables.length) throw new Error(`line ${i + 1}: ${syl.length} syllables ≠ ${tl.syllables.length}`);
    return { ...tl, syllables: tl.syllables.map((s, j) => ({ ...s, text: syl[j].text, space: syl[j].space })) };
  });
}

export function splitSyllables(line: string, lang: string): { text: string; space: boolean }[] {
  const out: { text: string; space: boolean }[] = [];
  for (const word of line.trim().split(/\s+/)) {
    const parts = lang === 'ko'
      ? [...word.replace(/-/g, '')].reduce<string[]>((acc, ch) => {
          if (/[가-힣]/.test(ch) || !acc.length) acc.push(ch); else acc[acc.length - 1] += ch; // punctuation sticks to the syllable
          return acc;
        }, [])
      : word.split('-').map((p, j, a) => (j < a.length - 1 ? p + '-' : p));
    parts.forEach((p, j) => out.push({ text: p, space: j === parts.length - 1 }));
  }
  return out;
}
