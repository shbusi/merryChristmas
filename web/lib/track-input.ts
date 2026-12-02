// Validate an uploaded lyric track against the song it belongs to. Pure; errors carry
// catalog codes (err.<code>) + vars so the UI can explain them in the reader's language.
import { isLocale } from './i18n/locales.ts';
import { parseLrc, type LyricLine } from './lyrics.ts';
import { retime, splitSyllables, type LyricTrack } from './tracks.ts';

export type TrackInput = { lang?: unknown; kind?: unknown; title?: unknown; text?: unknown; rights?: unknown; attest?: unknown };

export class TrackError extends Error {
  code: string;
  vars: Record<string, string | number>;
  constructor(code: string, vars: Record<string, string | number> = {}) { super(code); this.code = code; this.vars = vars }
}

const LRC_LINE = /^\s*\[\d{1,3}:\d{1,2}(?:\.\d{1,3})?\]/m;

export function buildTrack(
  input: TrackInput,
  song: { lang: string; lyrics: LyricLine[] },
  meta: { id: string; by: string; now?: string },
): LyricTrack {
  const lang = input.lang;
  if (!isLocale(lang)) throw new TrackError('track.lang');
  const kind = input.kind === 'sing' ? 'sing' : input.kind === 'translation' ? 'translation' : null;
  if (!kind) throw new TrackError('track.kind');
  if (lang === song.lang) throw new TrackError('track.sameLang');
  if (input.rights === 'licensed') throw new TrackError('track.licensed');
  if (input.rights !== 'pd' && input.rights !== 'own') throw new TrackError('track.rights');
  if (input.attest !== true && input.attest !== 'on') throw new TrackError('track.attest');
  const text = String(input.text ?? '').replace(/\r/g, '');
  if (!text.trim()) throw new TrackError('track.empty');
  const title = String(input.title ?? '').trim().slice(0, 120) || undefined;
  const base = { id: meta.id, lang, kind, title, rights: input.rights, by: meta.by.slice(0, 80), createdAt: meta.now ?? new Date().toISOString() } as const;

  if (kind === 'translation') {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.slice(0, 300));
    if (lines.length !== song.lyrics.length) throw new TrackError('track.lineCount', { got: lines.length, want: song.lyrics.length });
    return { ...base, lines };
  }

  // Singable lyrics: either LRC with its own timing, or plain lines laid on the original melody.
  if (LRC_LINE.test(text)) {
    const lyrics = parseLrc(text);
    if (!lyrics.length) throw new TrackError('track.lrc');
    return { ...base, lyrics };
  }
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length !== song.lyrics.length) throw new TrackError('track.lineCount', { got: lines.length, want: song.lyrics.length });
  for (let i = 0; i < lines.length; i++) {
    const got = splitSyllables(lines[i], lang).length, want = song.lyrics[i].syllables.length;
    if (got !== want) throw new TrackError('track.syllables', { line: i + 1, got, want });
  }
  return { ...base, lyrics: retime(song.lyrics, lines, lang) };
}
