'use client';
// Viewer page for a Chanyang Room live room: video + lyrics that follow *the frame on screen*
// (not the leader's real time), in the viewer's own language, with pronunciation, pitch guide,
// gifts to the song's creator, and song chapters for replays.
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Hls from 'hls.js';
import { creatorLabel } from '@/lib/display';
import { LOCALE_NAMES, isLocale } from '@/lib/i18n/locales';
import { NEEDS_PRON } from '@/lib/i18n/pron';
import { addState, chapters, songAt } from '@/lib/live/history';
import type { LiveState } from '@/lib/live/timeline';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { buildView, defaultView } from '@/lib/lyric-view';
import type { Note } from '@/lib/music/notes';
import { subOptions, titleIn, type LyricTrack } from '@/lib/tracks';
import PitchRoll from './PitchRoll';
import RubyText from './RubyText';
import TipPanel from './TipPanel';
import RoomChat, { type Viewer } from './RoomChat';
import { useI18n } from './I18nProvider';

type RoomInfo = { id: string; title: string; status: 'ready' | 'live' | 'ended'; sessionId: string; playback: string; history: LiveState[]; startedAt?: string; scheduledAt?: string };
type Song = { id: string; title: string; creatorName: string; lyrics: LyricLine[]; lang: string; titles?: Record<string, string>; tracks?: LyricTrack[]; melody?: Note[]; doPc?: number };

const CAPTURE_LAG_MS = 500;  // browser canvas → encoder → relay before the frame is time-stamped
const langName = (l: string) => (isLocale(l) ? LOCALE_NAMES[l] : l);

export default function Watch({ room: initial, inviteKey, payments, viewer, church }: { room: RoomInfo; inviteKey: string | null; payments: { stripe: boolean; paypalClientId: string | null }; viewer: Viewer; church: { id: string; name: string } | null }) {
  const { t, locale } = useI18n();
  const [room, setRoom] = useState(initial);
  const [song, setSong] = useState<Song | null>(null);
  const [viewSub, setViewSub] = useState<string | null | undefined>(undefined); // undefined = default for my language
  const [pron, setPron] = useState<boolean | undefined>(undefined);
  const [showRoll, setShowRoll] = useState(false);
  const [offsetMs, setOffsetMs] = useState(0);
  const [muted, setMuted] = useState(true);
  const [videoErr, setVideoErr] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const history = useRef<LiveState[]>(initial.history);
  const songs = useRef(new Map<string, Song>());
  const lineEls = useRef<HTMLDivElement[]>([]);
  const songPos = useRef(0);
  const trackRef = useRef('original');
  const currentId = useRef<string | null>(null);
  const [, bump] = useState(0);

  // invite-only rooms: Safari's native player can't add headers, so scope a cookie to this room's media path
  useEffect(() => {
    if (inviteKey) document.cookie = `rk=${encodeURIComponent(inviteKey)}; path=/live-hls/${room.id}; samesite=lax`;
  }, [inviteKey, room.id]);

  // video
  useEffect(() => {
    const v = videoRef.current;
    if (!v || room.status === 'ready') return;
    setVideoErr('');
    if (Hls.isSupported()) {
      const hls = new Hls({
        liveSyncDurationCount: 3,
        xhrSetup: xhr => { if (inviteKey) xhr.setRequestHeader('x-room-key', inviteKey) },
      });
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) setVideoErr(t('watch.videoErr')) });
      hls.loadSource(room.playback);
      hls.attachMedia(v);
      hlsRef.current = hls;
      return () => { hls.destroy(); hlsRef.current = null };
    }
    if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = room.playback; return }
    setVideoErr(t('watch.unsupported'));
  }, [room.playback, room.status, inviteKey, t]);

  // live state stream (keeps history current for late frames) + status polling
  useEffect(() => {
    if (room.status === 'ended') return;
    const es = room.sessionId ? new EventSource(`/api/live/sessions/${room.sessionId}/events`) : null; // scheduled rooms: no session yet
    es?.addEventListener('state', ev => { history.current = addState(history.current, JSON.parse((ev as MessageEvent).data)) });
    const poll = setInterval(async () => {
      const r = await fetch(`/api/rooms/${room.id}${inviteKey ? `?k=${encodeURIComponent(inviteKey)}` : ''}`);
      if (r.ok) { const j = await r.json(); if (j.status !== room.status || j.sessionId !== room.sessionId) setRoom(x => ({ ...x, status: j.status, sessionId: j.sessionId })) }
    }, 10000);
    return () => { es?.close(); clearInterval(poll) };
  }, [room.id, room.sessionId, room.status, inviteKey]);

  /** Wall-clock time (server ms) of the frame on screen, from the HLS program-date-time. */
  function frameWall(): number | null {
    const v = videoRef.current;
    if (!v) return null;
    const hls = hlsRef.current;
    const start = (v as HTMLVideoElement & { getStartDate?: () => Date }).getStartDate?.()?.getTime();
    const pdt = hls ? hls.playingDate?.getTime() : start !== undefined ? start + v.currentTime * 1000 : undefined;
    return pdt && Number.isFinite(pdt) ? pdt - CAPTURE_LAG_MS - offsetMs : null;
  }

  async function fetchSong(id: string): Promise<Song | null> {
    if (songs.current.has(id)) return songs.current.get(id)!;
    const r = await fetch(`/api/songs/${id}?full=1`);
    if (!r.ok) return null;
    const s = await r.json() as Song;
    songs.current.set(id, s);
    return s;
  }
  async function loadSong(id: string) {
    const s = await fetchSong(id);
    if (s && currentId.current === id) setSong(s);
  }

  const view = useMemo(() => {
    if (!song) return null;
    const def = defaultView(song, locale);
    const sub = viewSub === undefined ? def.sub : viewSub;
    return buildView(song, { track: trackRef.current, sub, pron: pron ?? def.pron });
  }, [song, viewSub, pron, locale]);
  const viewRef = useRef(view);
  viewRef.current = view;

  // frame loop: which song/line is on screen
  useEffect(() => {
    let raf = 0, lastLine = -2, lastSyl = -2, lastView: unknown = null;
    const loop = () => {
      const wall = frameWall();
      const at = wall != null ? songAt(history.current, wall) : null;
      const id = at?.state.songId ?? null;
      if (id && id !== currentId.current) { currentId.current = id; loadSong(id) }
      if (at && at.state.track !== trackRef.current) { trackRef.current = at.state.track ?? 'original'; setSong(s => (s ? { ...s } : s)) }
      const v = viewRef.current;
      songPos.current = at?.position ?? 0;
      if (v) {
        const tt = songPos.current;
        const li = lineAt(v.lyrics, tt);
        const syl = li < 0 ? -1 : v.lyrics[li].syllables.findLastIndex(x => x.start <= tt);
        if (li !== lastLine || syl !== lastSyl || v !== lastView) {
          lineEls.current.forEach((el, i) => {
            if (!el) return;
            el.hidden = !(li < 0 ? i === 0 : i === li || i === li + 1);
            el.className = 'live-group' + (i === li ? ' now' : ' next');
            el.querySelectorAll<HTMLSpanElement>('.syl').forEach((sp, j) => { sp.className = i < li ? 'syl done' : i > li ? 'syl' : j < syl ? 'syl done' : j === syl ? 'syl on' : 'syl' });
          });
          lastLine = li; lastSyl = syl; lastView = v;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song?.id, offsetMs]);

  // replay chapters: seek the video to when each song started
  const chaps = useMemo(() => (room.status === 'ended' ? chapters(history.current) : []), [room.status]);
  useEffect(() => { Promise.all(chaps.map(c => fetchSong(c.songId))).then(() => bump(n => n + 1)) }, [chaps]); // chapter titles
  function seekToWall(wall: number) {
    const v = videoRef.current;
    const frag = hlsRef.current?.levels?.[0]?.details?.fragments?.[0];
    const start = frag?.programDateTime ?? (v as HTMLVideoElement & { getStartDate?: () => Date })?.getStartDate?.().getTime();
    if (v && start) { v.currentTime = Math.max(0, (wall + CAPTURE_LAG_MS - start) / 1000 + (frag?.start ?? 0)); v.play().catch(() => {}) }
  }

  const subs = song ? subOptions(song).filter(l => l !== view?.lang) : [];
  const pronUseful = !!view && (NEEDS_PRON.has(view.lang) || (view.subLang ? NEEDS_PRON.has(view.subLang) : false));

  return (
    <div className="watch">
      <div className="watch-main">
        <div className="watch-video">
          {room.status === 'ready' ? <div className="watch-wait">{room.scheduledAt ? <Countdown at={room.scheduledAt} /> : t('watch.waiting')}</div> : (
            <video ref={videoRef} autoPlay muted={muted} playsInline controls={room.status === 'ended'} aria-label={room.title} />
          )}
          {room.status === 'live' && <span className="live-badge">{t('live.badge')}</span>}
          {room.status !== 'ready' && muted && <button className="watch-unmute primary" onClick={() => { setMuted(false); videoRef.current?.play().catch(() => {}) }}>{t('watch.unmute')}</button>}
          {videoErr && <p className="err watch-err">{videoErr}</p>}
        </div>

        <div className="watch-lyrics">
          {song && view ? (
            <>
              <div className="watch-song">
                <b lang={titleIn(song, locale) === song.title ? song.lang : locale}>{titleIn(song, locale)}</b>
                <span className="note">{creatorLabel(song.creatorName).name}</span>
              </div>
              <div className="live-lines">
                {view.lyrics.map((line, i) => (
                  <div key={`${song.id}-${trackRef.current}-${i}`} className="live-group" hidden={i > 0} ref={el => { if (el) lineEls.current[i] = el }}>
                    <div className="live-line" lang={view.lang}>
                      {line.syllables.map((s, j) => <span key={j}><span className="syl"><RubyText text={s.text} reading={!!pron} /></span>{s.space ? ' ' : ''}</span>)}
                    </div>
                    {view.pron[i] && <div className="live-pron">{view.pron[i]}</div>}
                    {view.sub[i] && <div className="live-sub" lang={view.subLang ?? undefined}><RubyText text={view.sub[i]!} reading={!!pron} /></div>}
                  </div>
                ))}
              </div>
              {showRoll && song.melody?.length ? (
                <PitchRoll notes={song.melody} keyShift={0} doPc={song.doPc ?? 0} notation={locale.startsWith('zh') ? 'number' : 'solfege'} locale={locale}
                  getTime={() => songPos.current} samples={{ current: [] }} ariaLabel={t('practice.rollAria')} />
              ) : null}
            </>
          ) : <p className="note">{t('watch.noSong')}</p>}
        </div>

        <div className="view-bar watch-controls">
          {subs.length > 0 && (
            <label className="mini">{t('player.view.sub')}
              <select value={(viewSub === undefined ? view?.subLang : viewSub) ?? ''} onChange={e => setViewSub(e.target.value || null)}>
                <option value="">{t('player.view.none')}</option>
                {subs.map(l => <option key={l} value={l}>{langName(l)}</option>)}
              </select>
            </label>
          )}
          {pronUseful && <button className="switch" aria-pressed={!!(pron ?? (song ? defaultView(song, locale).pron : false))} onClick={() => setPron(!(pron ?? (song ? defaultView(song, locale).pron : false)))}><span className="dot" aria-hidden="true" />{t('player.view.pron')}</button>}
          {song?.melody?.length ? <button className="switch" aria-pressed={showRoll} onClick={() => setShowRoll(!showRoll)}><span className="dot" aria-hidden="true" />{t('practice.roll')}</button> : null}
          <details>
            <summary className="note">{t('watch.sync')}</summary>
            <label><span>{t('player.sync.label', { ms: offsetMs })}</span>
              <input type="range" min={-2000} max={2000} step={50} value={offsetMs} onChange={e => setOffsetMs(Number(e.target.value))} /></label>
          </details>
        </div>

        {chaps.length > 0 && (
          <div className="panel">
            <h3>{t('watch.chapters')}</h3>
            <ol className="chapters">
              {chaps.map((c, i) => <li key={i}><button onClick={() => seekToWall(c.at)}>{songs.current.has(c.songId) ? titleIn(songs.current.get(c.songId)!, locale) : '…'}</button></li>)}
            </ol>
          </div>
        )}
      </div>
      <div className="watch-side">
        <div className="panel">
          <span className={`pill ${room.status === 'live' ? '' : 'muted'}`}>{t(`watch.status.${room.status}`)}</span>
          <h2>{room.title}</h2>
          {church && <p><Link href={`/c/${church.id}`}>{church.name}</Link></p>}
          <p className="note">{t('watch.lede')}</p>
        </div>
        <RoomChat roomId={room.id} status={room.status} inviteKey={inviteKey} viewer={viewer} getWall={frameWall} />
        {song && <TipPanel songId={song.id} creatorName={song.creatorName} stripe={payments.stripe} paypalClientId={payments.paypalClientId} />}
      </div>
    </div>
  );
}

/** "Starts in 2h 05m" for scheduled rooms; ticks every second. */
export function Countdown({ at }: { at: string }) {
  const { t, locale } = useI18n();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const iv = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(iv) }, []);
  const when = new Date(at);
  const left = now == null ? null : Math.max(0, when.getTime() - now);
  const h = left == null ? 0 : Math.floor(left / 3600_000), m = left == null ? 0 : Math.floor(left / 60_000) % 60, sec = left == null ? 0 : Math.floor(left / 1000) % 60;
  return (
    <span className="countdown">
      <small>{when.toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>
      <b>{left == null ? '' : left === 0 ? t('watch.startingSoon') : t('watch.startsIn', { t: `${h > 0 ? `${h}:` : ''}${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}` })}</b>
    </span>
  );
}
