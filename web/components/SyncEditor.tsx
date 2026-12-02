'use client';
// Tap-to-sync: play the MR, tap once per syllable, get syllable-timed lyrics. No timestamps typed by hand.
import { useEffect, useMemo, useRef, useState } from 'react';
import { toLrc } from '@/lib/lyrics';
import { buildTimed, shiftTaps, splitLyrics } from '@/lib/sync';
import { useI18n } from './I18nProvider';

const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export default function SyncEditor({ getAudio, lang, onApply }: { getAudio: () => File | null; lang: string; onApply: (lrc: string) => void }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'write' | 'tap' | 'done'>('write');
  const [taps, setTaps] = useState<number[][]>([]);
  const [ends, setEnds] = useState<(number | undefined)[]>([]);
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [nudge, setNudge] = useState(-0.08); // people tap slightly late
  const [now, setNow] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const tapBtn = useRef<HTMLButtonElement>(null);
  const lines = useMemo(() => splitLyrics(text), [text]);

  // cursor = first untapped unit
  const li = taps.findIndex((l, i) => l.length < lines[i].length);
  const lineIdx = phase === 'tap' ? (li === -1 ? Math.min(taps.length, lines.length) : li) : -1;
  const unitIdx = lineIdx >= 0 && lineIdx < lines.length ? taps[lineIdx]?.length ?? 0 : 0;
  const total = lines.reduce((n, l) => n + l.length, 0), tapped = taps.reduce((n, l) => n + l.length, 0);

  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src]);
  useEffect(() => { if (audio.current) audio.current.playbackRate = rate }, [rate, src]);
  useEffect(() => {
    if (phase === 'write') return;
    let raf = 0;
    const loop = () => { setNow(audio.current?.currentTime ?? 0); raf = requestAnimationFrame(loop) };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  function start() {
    setErr('');
    const f = getAudio();
    if (!f) { setErr(t('sync.err.noAudio')); return }
    if (lines.length === 0) { setErr(t('sync.err.noLyrics')); return }
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(f));
    setTaps([]); setEnds([]); setPhase('tap');
    setTimeout(() => tapBtn.current?.focus(), 50);
  }
  function tap() {
    const a = audio.current;
    if (!a || lineIdx >= lines.length) return;
    if (a.paused) { a.play().catch(() => {}); return } // first press starts the music
    const at = a.currentTime;
    setTaps(prev => {
      const next = prev.map(l => [...l]);
      (next[lineIdx] ||= []).push(at);
      if (lineIdx === lines.length - 1 && next[lineIdx].length === lines[lineIdx].length) setPhase('done');
      return next;
    });
  }
  /** Mark where the line that was just finished stops (for a rest before the next line). */
  function endLine() {
    const a = audio.current;
    const done = unitIdx === 0 ? lineIdx - 1 : -1;
    if (!a || done < 0) return;
    setEnds(prev => { const n = [...prev]; n[done] = a.currentTime; return n });
  }
  function undoLine() {
    const a = audio.current;
    const target = unitIdx > 0 ? lineIdx : Math.max(0, lineIdx - 1);
    const back = taps[target]?.[0];
    setTaps(prev => prev.slice(0, target));
    setEnds(prev => prev.slice(0, target));
    setPhase('tap');
    if (a) a.currentTime = Math.max(0, (back ?? a.currentTime) - 3);
    tapBtn.current?.focus();
  }
  // keys work anywhere on the page while tapping (not only when the tap button has focus)
  const handlers = useRef({ tap, endLine, undoLine });
  handlers.current = { tap, endLine, undoLine };
  useEffect(() => {
    if (phase !== 'tap') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); if (!e.repeat) handlers.current.tap() }
      else if (e.key === 'Enter') { e.preventDefault(); handlers.current.endLine() }
      else if (e.key === 'Backspace') { e.preventDefault(); handlers.current.undoLine() }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  const timed = useMemo(() => buildTimed(lines, shiftTaps(taps, nudge), ends.map(x => (x === undefined ? x : Math.max(0, x + nudge))), audio.current?.duration || undefined), [lines, taps, ends, nudge]);
  const preview = (i: number, j: number) => {
    const s = timed[i]?.syllables[j];
    return s ? (now >= s.end ? 'done' : now >= s.start ? 'on' : '') : '';
  };

  if (phase === 'write') {
    return (
      <div className="sync">
        <p className="note">{t('sync.help')}</p>
        <label htmlFor="sync-text">{t('sync.lyrics')}
          <textarea id="sync-text" value={text} onChange={e => setText(e.target.value)} lang={lang} spellCheck={false} placeholder={t('sync.lyrics.ph')} />
        </label>
        {lines.length > 0 && <p className="note">{t('sync.count', { lines: lines.length, units: total })}</p>}
        {lines[0] && <p className="sync-units" lang={lang} aria-label={t('sync.previewAria')}>{lines[0].map((u, j) => <span key={j} className="unit">{u.text}</span>)}</p>}
        {err && <p className="err" role="alert">{err}</p>}
        <div><button type="button" className="primary" onClick={start}>{t('sync.start')}</button></div>
      </div>
    );
  }

  return (
    <div className="sync">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audio} src={src} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} preload="auto" />
      <div className="sync-bar">
        <button type="button" onClick={() => { const a = audio.current; if (a) (a.paused ? a.play() : a.pause()) }}>{playing ? t('player.pause') : t('player.play')}</button>
        <span className="num note">{fmt(now)}</span>
        <label className="mini">{t('practice.speed')}
          <select value={rate} onChange={e => setRate(Number(e.target.value))}><option value={1}>100%</option><option value={0.75}>75%</option><option value={0.5}>50%</option></select>
        </label>
        <span className="note num" role="status">{t('sync.progress', { done: tapped, total })}</span>
      </div>

      <div className="sync-lines" lang={lang}>
        {lines.map((l, i) => (Math.abs(i - (phase === 'done' ? Math.max(0, timed.findLastIndex(x => x.start <= now)) : lineIdx)) <= 2 || phase === 'done') && (
          <p key={i} className={`sync-units${i === lineIdx ? ' cur' : ''}`}>
            {l.map((u, j) => {
              const state = phase === 'done' ? preview(i, j) : i < lineIdx || (i === lineIdx && j < unitIdx) ? 'done' : i === lineIdx && j === unitIdx ? 'next' : '';
              return <span key={j} className={`unit ${state}`}>{u.text}{u.space ? ' ' : ''}</span>;
            })}
          </p>
        ))}
      </div>

      {phase === 'tap' ? (
        <>
          <button type="button" ref={tapBtn} className="primary sync-tap" onPointerDown={e => { e.preventDefault(); tap() }} onClick={e => e.preventDefault()} onKeyUp={e => e.preventDefault()}>
            {playing ? t('sync.tap') : t('sync.tapStart')}
          </button>
          <div className="row">
            <button type="button" onClick={endLine} disabled={!(unitIdx === 0 && lineIdx > 0)}>{t('sync.endLine')}</button>
            <button type="button" onClick={undoLine} disabled={tapped === 0}>{t('sync.undo')}</button>
            <button type="button" className="ghost" onClick={() => { audio.current?.pause(); setPhase('write') }}>{t('sync.editLyrics')}</button>
          </div>
          <p className="note">{t('sync.keys')}</p>
        </>
      ) : (
        <>
          <p className="ok" role="status">{t('sync.done')}</p>
          <label className="mini">{t('sync.nudge', { ms: Math.round(nudge * 1000) })}
            <input type="range" min={-0.4} max={0.2} step={0.01} value={nudge} onChange={e => setNudge(Number(e.target.value))} />
          </label>
          <div className="row">
            <button type="button" className="primary" onClick={() => { audio.current?.pause(); onApply(toLrc(timed)) }}>{t('sync.apply')}</button>
            <button type="button" onClick={() => { const a = audio.current; if (a) { a.currentTime = 0; a.play().catch(() => {}) } }}>{t('sync.replay')}</button>
            <button type="button" onClick={undoLine}>{t('sync.undo')}</button>
          </div>
        </>
      )}
    </div>
  );
}
