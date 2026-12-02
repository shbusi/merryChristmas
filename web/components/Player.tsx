'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KaraokeEngine } from '@/lib/audio/engine';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { mediaUrl } from '@/lib/media-url';
import LivePanel from './LivePanel';

type Props = { song: { id: string; title: string; creatorName: string; keys: number[]; hasGuide: boolean; lyrics: LyricLine[]; durationSec: number } };

const OFFSET_KEY = 'cy:offsetMs';
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const readOffset = () => { try { return Number(localStorage.getItem(OFFSET_KEY)) || 0 } catch { return 0 } };

export default function Player({ song }: Props) {
  const engine = useRef<KaraokeEngine | null>(null);
  const spans = useRef<HTMLSpanElement[][]>([]);
  const lineEls = useRef<HTMLDivElement[]>([]);
  const seekRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const countRef = useRef<HTMLDivElement>(null);
  const painted = useRef({ line: -2, syl: -2 });
  const counted = useRef(false);
  const raf = useRef(0);

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [key, setKey] = useState(0);
  const [keyBusy, setKeyBusy] = useState(false);
  const [guide, setGuide] = useState(true);
  const [offset, setOffset] = useState(0);
  const [duration, setDuration] = useState(song.durationSec);
  const [error, setError] = useState('');
  const [eng, setEng] = useState<KaraokeEngine | null>(null);

  const minKey = Math.min(...song.keys), maxKey = Math.max(...song.keys);

  const countPlay = useCallback(() => {
    if (counted.current) return;
    counted.current = true;
    fetch(`/api/songs/${song.id}/play`, { method: 'POST' }).catch(() => {});
  }, [song.id]);

  useEffect(() => {
    const e = new KaraokeEngine({
      urlFor: (stem, k) => mediaUrl(song.id, stem, k),
      hasGuide: song.hasGuide,
      onEnded: () => { setPlaying(false); countPlay(); counted.current = false; paint(0, true) },
    });
    e.userOffsetMs = readOffset();
    setOffset(e.userOffsetMs);
    engine.current = e;
    setEng(e);
    return () => { cancelAnimationFrame(raf.current); e.dispose(); engine.current = null; setEng(null) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song.id, song.hasGuide]);

  /** Update highlight classes directly on the DOM: no React re-render per frame. */
  function paint(t: number, force = false) {
    const lines = song.lyrics;
    const li = lineAt(lines, t);
    const sylIdx = li < 0 ? -1 : lines[li].syllables.findLastIndex(s => s.start <= t);
    const p = painted.current;
    if (force || li !== p.line) {
      lineEls.current.forEach((el, i) => { if (el) el.className = 'line' + (i === li ? ' now' : i === li + 1 ? ' next' : '') });
      spans.current.forEach((row, i) => row.forEach((sp, j) => {
        sp.className = i < li ? 'syl done' : i > li ? 'syl' : j < sylIdx ? 'syl done' : j === sylIdx ? 'syl on' : 'syl';
      }));
      lineEls.current[Math.max(0, li)]?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    } else if (li >= 0 && sylIdx !== p.syl) {
      spans.current[li].forEach((sp, j) => { sp.className = j < sylIdx ? 'syl done' : j === sylIdx ? 'syl on' : 'syl' });
    }
    painted.current = { line: li, syl: sylIdx };
    // count-in before the first line
    const first = lines[0]?.start ?? 0;
    if (countRef.current) countRef.current.textContent = t < first && engine.current?.playing ? `♪ 전주 · ${Math.ceil(first - t)}` : '';
  }

  function loop() {
    const e = engine.current;
    if (!e) return;
    const t = e.position();
    paint(t);
    if (seekRef.current && document.activeElement !== seekRef.current) seekRef.current.value = String(Math.max(0, t));
    if (timeRef.current) timeRef.current.textContent = fmt(Math.max(0, t));
    if (t > 30) countPlay();
    if (e.playing) raf.current = requestAnimationFrame(loop);
  }

  async function togglePlay() {
    const e = engine.current;
    if (!e) return;
    setError('');
    try {
      if (e.playing) { e.pause(); setPlaying(false); cancelAnimationFrame(raf.current); return }
      if (!ready) { await e.prepare(setLoading); setDuration(e.duration); setReady(true) }
      await e.play();
      setPlaying(true);
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(loop);
    } catch (err) {
      setError(err instanceof Error ? err.message : '재생할 수 없습니다.');
    }
  }

  async function changeKey(next: number) {
    const e = engine.current;
    if (!e || next < minKey || next > maxKey) return;
    setKeyBusy(true);
    try { await e.setKey(next); setKey(next) } catch { setError('해당 키의 음원을 불러오지 못했습니다.') }
    setKeyBusy(false);
  }

  async function seek(v: number) {
    await engine.current?.seek(v);
    paint(v, true);
  }

  function changeOffset(v: number) {
    setOffset(v);
    if (engine.current) engine.current.userOffsetMs = v;
    try { localStorage.setItem(OFFSET_KEY, String(v)) } catch { /* private mode */ }
  }

  // Re-apply classes after React renders (e.g. key change) at the current position, not 0.
  useEffect(() => { paint(engine.current?.position() ?? 0, true) });

  return (
    <>
    <div className="stage">
      {!ready && loading > 0 && <div className="loadbar" aria-label="음원 불러오는 중"><i style={{ width: `${Math.round(loading * 100)}%` }} /></div>}
      <div className="countin" ref={countRef} aria-hidden="true" />
      <div className="lyrics">
        {song.lyrics.map((line, i) => (
          <div key={i} className="line" ref={el => { if (el) lineEls.current[i] = el }}>
            {line.syllables.map((s, j) => (
              <span key={j}>
                <span className="syl" ref={el => { if (el) (spans.current[i] ||= [])[j] = el }}>{s.text}</span>
                {s.space ? ' ' : ''}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className="seek">
        <span ref={timeRef} className="num">0:00</span>
        <input ref={seekRef} type="range" min={0} max={duration || 1} step={0.1} defaultValue={0} disabled={!ready}
          aria-label="재생 위치" onChange={e => seek(Number(e.currentTarget.value))} />
        <span className="num">{fmt(duration)}</span>
      </div>
      <div className="controls">
        <button className="primary play-btn" onClick={togglePlay} aria-label={playing ? '일시정지' : '재생'}>{playing ? '❚❚ 일시정지' : loading > 0 && !ready ? `불러오는 중 ${Math.round(loading * 100)}%` : '▶ 재생'}</button>
        <div className="ctl">키
          <button onClick={() => changeKey(key - 1)} disabled={keyBusy || key <= minKey} aria-label="키 내리기">♭</button>
          <b className="num">{key > 0 ? `+${key}` : key}</b>
          <button onClick={() => changeKey(key + 1)} disabled={keyBusy || key >= maxKey} aria-label="키 올리기">♯</button>
        </div>
        {song.hasGuide && (
          <button className="switch" aria-pressed={guide} onClick={() => { const v = !guide; setGuide(v); engine.current?.setGuide(v) }}><span className="dot" aria-hidden="true" />가이드 멜로디 {guide ? '켜짐' : '꺼짐'}</button>
        )}
      </div>
      <details>
        <summary className="note">가사가 소리보다 빠르거나 느린가요? 싱크 맞추기</summary>
        <label style={{ marginTop: 8 }}><span>가사 늦추기 · <span className="num">{offset}ms</span> (블루투스 이어폰은 보통 +150~250ms)</span>
          <input type="range" min={-300} max={400} step={10} value={offset} onChange={e => changeOffset(Number(e.currentTarget.value))} />
        </label>
      </details>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
    <LivePanel engine={eng} song={{ id: song.id, title: song.title, creatorName: song.creatorName, lyrics: song.lyrics }} />
    </>
  );
}
