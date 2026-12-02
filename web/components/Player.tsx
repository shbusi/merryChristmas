'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KaraokeEngine } from '@/lib/audio/engine';
import { MicPitch, type MicSample } from '@/lib/audio/mic';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { NEEDS_PRON } from '@/lib/i18n/pron';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { buildView, defaultView, type LyricView } from '@/lib/lyric-view';
import { mediaUrl } from '@/lib/media-url';
import { accuracy, type Notation, type Note } from '@/lib/music/notes';
import { singOptions, subOptions, type LyricTrack } from '@/lib/tracks';
import KeyCoach from './KeyCoach';
import LivePanel from './LivePanel';
import PitchRoll from './PitchRoll';
import RubyText from './RubyText';
import { useI18n } from './I18nProvider';

type Props = { song: {
  id: string; title: string; creatorName: string; keys: number[]; hasGuide: boolean; lyrics: LyricLine[]; durationSec: number;
  lang: string; tracks: LyricTrack[]; melody: Note[]; doPc: number; parts: Record<string, Note[]>;
} };

const OFFSET_KEY = 'cy:offsetMs';
const VIEW_KEY = 'cy:view';
const PRACTICE_KEY = 'cy:practice';
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const readOffset = () => { try { return Number(localStorage.getItem(OFFSET_KEY)) || 0 } catch { return 0 } };
const langName = (l: string) => (isLocale(l) ? LOCALE_NAMES[l] : l);
const defaultNotation = (locale: string): Notation => (locale === 'ko' || locale === 'ja' ? 'solfege' : locale.startsWith('zh') ? 'number' : 'none');
const CUE_GAP = 1.2;   // seconds of rest before a line that earns an entry cue
const CUE_LEAD = 3;    // cue starts this many seconds before the line

export type MyKey = { plus: boolean; saved: number | null; set: number | null; range: { lo: number; hi: number } | null };
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };

export default function Player({ song, host, my }: Props & { host: { signedIn: boolean; canHost: boolean }; my?: MyKey }) {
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
  const mic = useRef<MicPitch | null>(null);
  const samples = useRef<MicSample[]>([]);
  const lastLine = useRef(-1);
  const loopRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(0);
  const [playing, setPlaying] = useState(false);
  // start in the worship-order key, else the singer's saved key (subscribers)
  const startKey = (() => { const k = my?.set ?? (my?.plus ? my.saved : null); return k !== null && k !== undefined && song.keys.includes(k) ? k : 0 })();
  const [key, setKey] = useState(startKey);
  const [savedKey, setSavedKey] = useState<number | null>(my?.plus ? my.saved ?? null : null);
  const sung = useRef({ sec: 0, since: 0, sum: 0, n: 0 });
  const [busy, setBusy] = useState(false);
  const [guideVol, setGuideVol] = useState(0.8);
  const [rate, setRate] = useState(1);
  const [part, setPart] = useState<string | null>(null);
  const [solo, setSolo] = useState(false);
  const [loopLine, setLoopLine] = useState<number | null>(null);
  const [micOn, setMicOn] = useState(false);
  const [feedback, setFeedback] = useState<{ line: number; score: number } | null>(null);
  const [notation, setNotation] = useState<Notation>(() => defaultNotation(locale));
  const [showRoll, setShowRoll] = useState(true);
  const [offset, setOffset] = useState(0);
  const [duration, setDuration] = useState(song.durationSec);
  const [error, setError] = useState('');
  const [eng, setEng] = useState<KaraokeEngine | null>(null);
  const [view, setView] = useState<LyricView>(() => defaultView(song, locale));
  loopRef.current = loopLine;

  // Restore per-reader preferences.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as Partial<LyricView> | null;
      if (saved) setView(v => ({
        ...v,
        sub: saved.sub === null || (saved.sub && subOptions(song).includes(saved.sub)) ? saved.sub ?? null : v.sub,
        pron: typeof saved.pron === 'boolean' ? saved.pron : v.pron,
      }));
      const p = JSON.parse(localStorage.getItem(PRACTICE_KEY) ?? 'null') as { notation?: Notation; showRoll?: boolean; guideVol?: number } | null;
      if (p?.notation) setNotation(p.notation);
      if (typeof p?.showRoll === 'boolean') setShowRoll(p.showRoll);
      if (typeof p?.guideVol === 'number') setGuideVol(p.guideVol);
    } catch { /* private mode */ }
  }, [song]);
  const savePractice = (patch: object) => {
    try { localStorage.setItem(PRACTICE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(PRACTICE_KEY) ?? '{}'), ...patch })) } catch { /* ok */ }
  };
  const updateView = (patch: Partial<LyricView>) => setView(v => {
    const next = { ...v, ...patch };
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ sub: next.sub, pron: next.pron })) } catch { /* ok */ }
    return next;
  });

  const lines = useMemo(() => buildView(song, view), [song, view]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  useEffect(() => { painted.current = { line: -2, syl: -2 } }, [lines]);

  const partNames = Object.keys(song.parts ?? {});
  const rollNotes = part && song.parts[part] ? song.parts[part] : song.melody;
  const minKey = Math.min(...song.keys), maxKey = Math.max(...song.keys);
  const sings = singOptions(song);
  const subs = subOptions(song).filter(l => l !== lines.lang);
  const pronUseful = NEEDS_PRON.has(lines.lang) || (lines.subLang ? NEEDS_PRON.has(lines.subLang) : false);
  const rollNotesRef = useRef(rollNotes);
  rollNotesRef.current = rollNotes;
  const keyRef = useRef(key);
  keyRef.current = key;

  // Practice log: time actually spent singing along (+ pitch accuracy with the mic on), sent when playback stops.
  const flushPractice = useCallback(() => {
    const s = sung.current;
    if (s.since) { s.sec += (Date.now() - s.since) / 1000; s.since = 0 }
    if (!host.signedIn || s.sec < 10) return;
    const payload = { songId: song.id, seconds: Math.round(s.sec), score: s.n ? s.sum / s.n : null, day: localDay() };
    sung.current = { sec: 0, since: 0, sum: 0, n: 0 };
    fetch('/api/me/practice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true }).catch(() => {});
  }, [song.id, host.signedIn]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') { const playing = !!engine.current?.playing; flushPractice(); if (playing) sung.current.since = Date.now() } };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flushPractice]);
  async function saveMyKey(k: number | null) {
    const r = await fetch('/api/me/keys', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ songId: song.id, key: k }) });
    if (r.ok) setSavedKey(k); else setError(t('player.err.key'));
  }

  const countPlay = useCallback(() => {
    if (counted.current) return;
    counted.current = true;
    fetch(`/api/songs/${song.id}/play`, { method: 'POST' }).catch(() => {});
  }, [song.id]);

  useEffect(() => {
    const e = new KaraokeEngine({
      urlFor: (stem, k, r) => mediaUrl(song.id, stem, k, r),
      hasGuide: song.hasGuide,
      parts: Object.keys(song.parts ?? {}),
      onEnded: () => { flushPractice(); setPlaying(false); countPlay(); counted.current = false; paint(0, true) },
    });
    e.startIn(startKey);
    e.userOffsetMs = readOffset();
    setOffset(e.userOffsetMs);
    engine.current = e;
    setEng(e);
    return () => { flushPractice(); cancelAnimationFrame(raf.current); mic.current?.stop(); mic.current = null; e.dispose(); engine.current = null; setEng(null) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song.id, song.hasGuide]);

  useEffect(() => { engine.current?.setGuideVolume(guideVol) }, [guideVol, eng]);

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
      if (li !== p.line) { // keep the current line centred in the stage without scrolling the page
        const el = lineEls.current[Math.max(0, li)], box = el?.parentElement;
        if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
      }
    } else if (li >= 0 && sylIdx !== p.syl) {
      spans.current[li]?.forEach((sp, j) => { if (sp) sp.className = j < sylIdx ? 'syl done' : j === sylIdx ? 'syl on' : 'syl' });
    }
    painted.current = { line: li, syl: sylIdx };

    // entry cue: intro countdown, then ● ● ● before any line that follows a rest
    let cue = '';
    const next = lyr[li + 1];
    if (engine.current?.playing && next) {
      const prevEnd = li >= 0 ? lyr[li].end : 0;
      const left = next.start - time;
      if (li < 0) cue = t('player.intro', { n: Math.ceil(left) });
      else if (next.start - prevEnd >= CUE_GAP && time >= prevEnd && left <= CUE_LEAD && left > 0) cue = '●'.repeat(Math.min(3, Math.ceil(left)));
    }
    if (countRef.current && countRef.current.textContent !== cue) countRef.current.textContent = cue;
  }

  function loop() {
    const e = engine.current;
    if (!e) return;
    const time = e.position();
    paint(time);
    if (seekRef.current && document.activeElement !== seekRef.current) seekRef.current.value = String(Math.max(0, time));
    if (timeRef.current) timeRef.current.textContent = fmt(Math.max(0, time));
    if (time > 30) countPlay();
    const lyr = linesRef.current.lyrics;
    // repeat one line
    const lp = loopRef.current;
    if (lp !== null && lyr[lp] && time > lyr[lp].end + 0.4) { e.seek(Math.max(0, lyr[lp].start - 1.5)); samples.current = [] }
    // per-line pitch feedback when the singer moves on
    const li = lineAt(lyr, time);
    if (li !== lastLine.current) {
      const done = lastLine.current;
      lastLine.current = li;
      if (mic.current && done >= 0 && li === done + 1 && rollNotesRef.current.length) {
        const score = accuracy(samples.current, rollNotesRef.current, keyRef.current, lyr[done].start, lyr[done].end + 0.2);
        if (score !== null) { setFeedback({ line: done, score }); sung.current.sum += score; sung.current.n++ }
      }
    }
    if (e.playing) raf.current = requestAnimationFrame(loop);
  }

  async function togglePlay() {
    const e = engine.current;
    if (!e) return;
    setError('');
    try {
      if (e.playing) { e.pause(); setPlaying(false); cancelAnimationFrame(raf.current); flushPractice(); return }
      if (!ready) { await e.prepare(setLoading); setDuration(e.duration); setReady(true) }
      await e.play();
      sung.current.since = Date.now();
      setPlaying(true);
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(loop);
    } catch {
      setError(t('player.err.play'));
    }
  }

  async function withBusy(fn: () => Promise<void>, errKey: string) {
    setBusy(true);
    try { await fn() } catch { setError(t(errKey)) }
    setBusy(false);
  }
  const changeKey = (next: number) => {
    const e = engine.current;
    if (!e || next < minKey || next > maxKey) return;
    return withBusy(async () => { await e.setKey(next); setKey(next) }, 'player.err.key');
  };
  const changeRate = (r: number) => withBusy(async () => { await engine.current?.setRate(r); setRate(r) }, 'player.err.key');
  const changePart = (p: string | null, s = solo) => withBusy(async () => { await engine.current?.setPart(p, s); setPart(p); setSolo(s) }, 'player.err.key');

  async function seek(v: number) {
    await engine.current?.seek(v);
    paint(v, true);
  }

  function changeOffset(v: number) {
    setOffset(v);
    if (engine.current) engine.current.userOffsetMs = v;
    try { localStorage.setItem(OFFSET_KEY, String(v)) } catch { /* private mode */ }
  }

  async function toggleMic() {
    const e = engine.current;
    if (!e) return;
    if (mic.current) { mic.current.stop(); mic.current = null; setMicOn(false); setFeedback(null); return }
    setError('');
    try {
      const m = new MicPitch(e.audioContext());
      await m.start(midi => {
        const now = (engine.current?.position() ?? 0) - m.inputLatency();
        const arr = samples.current;
        arr.push({ t: now, midi });
        if (arr.length > 2000) arr.splice(0, arr.length - 1500);
      });
      mic.current = m;
      setMicOn(true);
    } catch {
      setError(t('practice.micBlocked'));
    }
  }

  function toggleLoop() {
    if (loopLine !== null) { setLoopLine(null); return }
    const li = lineAt(linesRef.current.lyrics, engine.current?.position() ?? 0);
    setLoopLine(Math.max(0, li));
  }

  // Re-apply classes after React renders (key change, view change) at the current position, not 0.
  useEffect(() => { paint(engine.current?.position() ?? 0, true) });

  const fbText = feedback ? (feedback.score >= 0.7 ? t('practice.fb.good') : feedback.score >= 0.4 ? t('practice.fb.ok') : t('practice.fb.try')) : '';

  return (
    <>
    <div className="stage-wrap">
    <div className="stage">
      {!ready && loading > 0 && <div className="loadbar" aria-label={t('player.loading', { p: Math.round(loading * 100) })}><i style={{ width: `${Math.round(loading * 100)}%` }} /></div>}
      {song.melody.length > 0 && (
        <div className="roll-wrap">
          {showRoll && (
            <PitchRoll notes={rollNotes} keyShift={key} doPc={song.doPc} notation={notation} locale={locale}
              getTime={() => engine.current?.position() ?? 0} samples={samples} ariaLabel={t('practice.rollAria')} />
          )}
        </div>
      )}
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
              {loopLine === i && <span className="pill loop-pill">{t('practice.looping')}</span>}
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
          <button onClick={() => changeKey(key - 1)} disabled={busy || key <= minKey} aria-label={t('player.keyDown')}>♭</button>
          <b className="num">{key > 0 ? `+${key}` : key}</b>
          <button onClick={() => changeKey(key + 1)} disabled={busy || key >= maxKey} aria-label={t('player.keyUp')}>♯</button>
        </div>
        {my && host.signedIn && (my.plus
          ? savedKey === key
            ? <button className="mykey on" onClick={() => saveMyKey(null)} aria-pressed="true" title={t('mykey.clear')}>★ {t('mykey.saved')}</button>
            : <button className="mykey" onClick={() => saveMyKey(key)} aria-pressed="false">☆ {t('mykey.save')}</button>
          : <a className="btn mykey" href="/pricing" title={t('mykey.plusHint')}>☆ {t('mykey.save')} · Plus</a>)}
        {song.hasGuide && (
          <label className="mini vol">{t('practice.guideVol')}
            <input type="range" min={0} max={1} step={0.05} value={guideVol} onChange={e => { const v = Number(e.target.value); setGuideVol(v); savePractice({ guideVol: v }) }} aria-label={t('practice.guideVol')} />
          </label>
        )}
      </div>

    </div>

    <div className="panel tools">
      <span className="eyebrow">{t('player.view.label')}</span>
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
      {song.melody.length > 0 && (
          <div className="roll-head">
            <button className="switch" aria-pressed={showRoll} onClick={() => { setShowRoll(!showRoll); savePractice({ showRoll: !showRoll }) }}>
              <span className="dot" aria-hidden="true" />{t('practice.roll')}
            </button>
            {showRoll && (
              <label className="mini">{t('practice.notation')}
                <select value={notation} onChange={e => { const v = e.target.value as Notation; setNotation(v); savePractice({ notation: v }) }}>
                  <option value="none">{t('practice.notation.none')}</option>
                  <option value="solfege">{t('practice.notation.solfege')}</option>
                  <option value="number">{t('practice.notation.number')}</option>
                  <option value="letter">{t('practice.notation.letter')}</option>
                </select>
              </label>
            )}
            {micOn && fbText && <span className={`fb ${feedback!.score >= 0.7 ? 'good' : feedback!.score >= 0.4 ? 'ok' : 'try'}`} role="status">{fbText} · {Math.round(feedback!.score * 100)}%</span>}
          </div>
      )}
      <span className="eyebrow">{t('practice.label')}</span>
      <div className="practice" role="group" aria-label={t('practice.label')}>
        <label className="mini">{t('practice.speed')}
          <select value={rate} onChange={e => changeRate(Number(e.target.value))} disabled={busy}>
            <option value={1}>100%</option><option value={0.9}>90%</option><option value={0.8}>80%</option>
          </select>
        </label>
        {partNames.length > 0 && (
          <label className="mini">{t('practice.part')}
            <select value={part ?? ''} onChange={e => changePart(e.target.value || null)} disabled={busy}>
              <option value="">{t('practice.part.melody')}</option>
              {partNames.map(p => <option key={p} value={p}>{t(`practice.part.${p}`)}</option>)}
            </select>
          </label>
        )}
        {part && <label className="check mini-check"><input type="checkbox" checked={solo} onChange={e => changePart(part, e.target.checked)} /> {t('practice.solo')}</label>}
        <button aria-pressed={loopLine !== null} onClick={toggleLoop} disabled={!ready}>{loopLine !== null ? t('practice.loopOff') : t('practice.loop')}</button>
        {song.melody.length > 0 && <button aria-pressed={micOn} onClick={toggleMic}>{micOn ? t('practice.micOff') : t('practice.micOn')}</button>}
      </div>
      {micOn && <p className="note">{t('practice.micHelp')}</p>}

      {song.melody.length > 0 && (
        <details>
          <summary className="note">{t('coach.summary')}</summary>
          <KeyCoach melody={song.melody} keys={song.keys} currentKey={key} account={host.signedIn ? my?.range ?? null : undefined} sync={host.signedIn} getCtx={() => engine.current?.audioContext() ?? null} onApply={k => changeKey(k)} />
        </details>
      )}
      <details>
        <summary className="note">{t('player.sync.summary')}</summary>
        <label style={{ marginTop: 8 }}>
          <span>{t('player.sync.label', { ms: offset })}</span>
          <input type="range" min={-300} max={400} step={10} value={offset} onChange={e => changeOffset(Number(e.currentTarget.value))} />
        </label>
      </details>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
    </div>
    <LivePanel host={host} engine={eng} view={view} lines={lines} song={{ id: song.id, title: song.title, creatorName: song.creatorName, melody: song.melody }} />
    </>
  );
}
