import { parseRuby, stripRuby } from '@/lib/i18n/ruby';

/** Lyric text with optional furigana / pinyin above annotated characters. */
export default function RubyText({ text, reading }: { text: string; reading: boolean }) {
  if (!reading || !text.includes('{')) return <>{stripRuby(text)}</>;
  return (
    <>
      {parseRuby(text).map((s, i) => s.reading
        ? <ruby key={i}>{s.base}<rt>{s.reading}</rt></ruby>
        : <span key={i}>{s.base}</span>)}
    </>
  );
}
