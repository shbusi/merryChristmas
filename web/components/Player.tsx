'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KaraokeEngine } from '@/lib/audio/engine';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { NEEDS_PRON } from '@/lib/i18n/pron';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { buildView, defaultView, type LyricView } from '@/lib/lyric-view';
import { mediaUrl } from '@/lib/media-url';
import { singOptions, subOptions, type LyricTrack } from '@/lib/tracks';
import LivePanel from './LivePanel';
import RubyText from './RubyText';
import { useI18n } from './I18nProvider';

type Props = { song: { id: string; title: string; creatorName: string; keys: number[]; hasGuide: boolean; lyrics: LyricLine[]; durationSec: number; lang: string; tracks: LyricTrack[] } };

const OFFSET_KEY = 'cy:offsetMs';
const VIEW_KEY = 'cy:view';
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const readOffset = () => { try { return Number(localStorage.getItem(OFFSET_KEY)) || 0 } catch { return 0 } };
const langName = (l: string) => (isLocale(l) ? LOCALE_NAMES[l] : l);

export default function Player({ song }: Props) {
  const { t, locale } = useI18n();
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
  const [view, setView] = useState<LyricView>(() => defaultView(song, locale));

  // Restore the reader's last sub/pron choice where this song supports it.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as Partial<LyricView> | null;
      if (saved) setView(v => ({
        ...v,
        sub: saved.sub === null || (saved.sub && subOptions(song).includes(saved.sub)) ? saved.sub ?? null : v.sub,
        pron: typeof saved.pron === 'boolean' ? saved.pron : v.pron,
      }));
    } catch { /* private mode */ }
  }, [song]);
  const updateView = (patch: Partial<LyricView>) => setView(v => {
    const next = { ...v, ...patch };
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ sub: next.sub, pron: next.pron })) } catch { /* ok */ }
    return next;
  });

  const lines = useMemo(() => buildView(song, view), [song, view]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  useEffect(() => { painted.current = { line: -2, syl: -2 } }, [lines]);

  const minKey = Math.min(...song.keys), maxKey = Math.max(...song.keys);
  const sings = singOptions(song);
  const subs = subOptions(song).filter(l => l !== lines.lang);
  const pronUseful = NEEDS_PRON.has(lines.lang) || (lines.subLang ? NEEDS_PRON.has(lines.subLang) : false);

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
  function paint(time: number, force = false) {
    const lyr = linesRef.current.lyrics;
    const li = lineAt(lyr, time);
    const sylIdx = li < 0 ? -1 : lyr[li].syllables.findLastIndex(s => s.start <= time);
    const p = painted.current;
    if (force || li !== p.line) {
      lineEls.current.forEach((el, i) => { if (el) el.className = 'lgroup' + (i === li ? ' now' : i === li + 1 ? ' next' : '') });
      spans.current.forEach((row, i) => row?.forEach((sp, j) => {
        if (sp) sp.className = i < li ? 'syl done' : i > li ? 'syl' : j < sylIdx ? 'syl done' : j === sylIdx ? 'syl on' : 'syl';
      }));
      if (li !== p.line) lineEls.current[Math.max(0, li)]?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    } else if (li >= 0 && sylIdx !== p.syl) {
      spans.current[li]?.forEach((sp, j) => { if (sp) sp.className = j < sylIdx ? 'syl done' : j === sylIdx ? 'syl on' : 'syl' });
    }
    painted.current = { line: li, syl: sylIdx };
    const first = lyr[0]?.start ?? 0;
    if (countRef.current) countRef.current.textContent = time < first && engine.current?.playing ? t('player.intro', { n: Math.ceil(first - time) }) : '';
  }

  function loop() {
    const e = engine.current;
    if (!e) return;
    const time = e.position();
    paint(time);
    if (seekRef.current && document.activeElement !== seekRef.current) seekRef.current.value = String(Math.max(0, time));
    if (timeRef.current) timeRef.current.textContent = fmt(Math.max(0, time));
    if (time > 30) countPlay();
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
    } catch {
      setError(t('player.err.play'));
    }
  }

  async function changeKey(next: number) {
    const e = engine.current;
    if (!e || next < minKey || next > maxKey) return;
    setKeyBusy(true);
    try { await e.setKey(next); setKey(next) } catch { setError(t('player.err.key')) }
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

  // Re-apply classes after React renders (key change, view change) at the current position, not 0.
  useEffect(() => { paint(engine.current?.position() ?? 0, true) });

  return (
    <>
    <div className="stage">
      {!ready && loading > 0 && <div className="loadbar" aria-label={t('player.loading', { p: Math.round(loading * 100) })}><i style={{ width: `${Math.round(loading * 100)}%` }} /></div>}
      <div className="view-bar" role="group" aria-label={t('player.view.label')}>
        {sings.length > 1 && (
          <label className="mini">{t('player.view.sing')}
            <select value={view.track} onChange={e => updateView({ track: e.target.value })}>
              {sings.map(o => <option key={o.value} value={o.value}>{langName(o.lang)}{o.value === 'original' ? ` · ${t('player.view.original')}` : ''}</option>)}
            </select>
          </label>
        )}
        {subs.length > 0 && (
          <label className="mini">{t('player.view.sub')}
            <select value={view.sub ?? ''} onChange={e => updateView({ sub: e.target.value || null })}>
              <option value="">{t('player.view.none')}</option>
              {subs.map(l => <option key={l} value={l}>{langName(l)}</option>)}
            </select>
          </label>
        )}
        {pronUseful && (
          <button className="switch" aria-pressed={view.pron} onClick={() => updateView({ pron: !view.pron })}>
            <span className="dot" aria-hidden="true" />{t('player.view.pron')}
          </button>
        )}
      </div>
      <div className="countin" ref={countRef} aria-hidden="true" />
      <div className="lyrics">
        {lines.lyrics.map((line, i) => (
          <div key={`${view.track}-${i}`} className="lgroup" ref={el => { if (el) lineEls.current[i] = el }}>
            <div className="line" lang={lines.lang}>
              {line.syllables.map((s, j) => (
                <span key={j}>
                  <span className="syl" ref={el => { if (el) (spans.current[i] ||= [])[j] = el }}><RubyText text={s.text} reading={view.pron} /></span>
                  {s.space ? ' ' : ''}
                </span>
              ))}
            </div>
            {lines.pron[i] && <div className="pron" lang={`${lines.lang}-Latn`}>{lines.pron[i]}</div>}
            {lines.sub[i] && <div className="sub" lang={lines.subLang ?? undefined}><RubyText text={lines.sub[i]!} reading={view.pron} /></div>}
          </div>
        ))}
      </div>
      <div className="seek">
        <span ref={timeRef} className="num">0:00</span>
        <input ref={seekRef} type="range" min={0} max={duration || 1} step={0.1} defaultValue={0} disabled={!ready}
          aria-label={t('player.position')} onChange={e => seek(Number(e.currentTarget.value))} />
        <span className="num">{fmt(duration)}</span>
      </div>
      <div className="controls">
        <button className="primary play-btn" onClick={togglePlay}>
          {playing ? t('player.pause') : loading > 0 && !ready ? t('player.loading', { p: Math.round(loading * 100) }) : t('player.play')}
        </button>
        <div className="ctl">{t('player.key')}
          <button onClick={() => changeKey(key - 1)} disabled={keyBusy || key <= minKey} aria-label={t('player.keyDown')}>♭</button>
          <b className="num">{key > 0 ? `+${key}` : key}</b>
          <button onClick={() => changeKey(key + 1)} disabled={keyBusy || key >= maxKey} aria-label={t('player.keyUp')}>♯</button>
        </div>
        {song.hasGuide && (
          <button className="switch" aria-pressed={guide} onClick={() => { const v = !guide; setGuide(v); engine.current?.setGuide(v) }}>
            <span className="dot" aria-hidden="true" />{guide ? t('player.guideOn') : t('player.guideOff')}
          </button>
        )}
      </div>
      <details>
        <summary className="note">{t('player.sync.summary')}</summary>
        <label style={{ marginTop: 8 }}>
          <span>{t('player.sync.label', { ms: offset })}</span>
          <input type="range" min={-300} max={400} step={10} value={offset} onChange={e => changeOffset(Number(e.currentTarget.value))} />
        </label>
      </details>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
    <LivePanel engine={eng} view={view} lines={lines} song={{ id: song.id, title: song.title, creatorName: song.creatorName }} />
    </>
  );
}
