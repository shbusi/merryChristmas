// What the singer sees: which lyrics are sung, which language sits underneath, and
// whether pronunciation is shown. Shared by the player, OBS/projector views and the stream canvas.
import { stripRuby } from './i18n/ruby';
import { NEEDS_PRON, pronounce } from './i18n/pron';
import type { LyricLine } from './lyrics';
import { lineText, linesIn, mainLyrics, ORIGINAL, type LyricTrack } from './tracks';

export type LyricView = { track: string; sub: string | null; pron: boolean };
export type ViewSong = { lang: string; lyrics: LyricLine[]; title: string; tracks?: LyricTrack[] };
export type ViewLines = { lang: string; lyrics: LyricLine[]; sub: (string | null)[]; subLang: string | null; pron: (string | null)[] };

/** Sensible first view for a reader whose UI language is `locale`. */
export function defaultView(song: ViewSong, locale: string): LyricView {
  const own = song.lang === locale;
  const sub = !own && linesIn(song, locale) ? locale : null;
  return { track: ORIGINAL, sub, pron: !own && NEEDS_PRON.has(song.lang) };
}

export function buildView(song: ViewSong, view: LyricView): ViewLines {
  const main = mainLyrics(song, view.track);
  const subLang = view.sub && view.sub !== main.lang ? view.sub : null;
  const subRaw = subLang ? linesIn(song, subLang) : null;
  return {
    lang: main.lang,
    lyrics: main.lyrics,
    subLang: subRaw ? subLang : null,
    sub: main.lyrics.map((_, i) => subRaw?.[i] ?? null),
    pron: main.lyrics.map(l => (view.pron ? pronounce(lineText(l), main.lang) : null)),
  };
}

/** Plain strings for the stream canvas (no ruby markup). */
export const plainSub = (v: ViewLines) => v.sub.map(s => (s ? stripRuby(s) : null));
