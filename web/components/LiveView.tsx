'use client';
// Follower screen for a live session: OBS overlay (transparent) or projector/TV screen.
// Follows the controller's clock and lyric view; with audio=1 it also plays the MR in sync.
import { useEffect, useMemo, useRef, useState } from 'react';
import { KaraokeEngine } from '@/lib/audio/engine';
import { creatorLabel } from '@/lib/display';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { buildView } from '@/lib/lyric-view';
import { mediaUrl } from '@/lib/media-url';
import { clockOffset, IDLE, needsResync, positionAt, type LiveState } from '@/lib/live/timeline';
import { titleIn, type LyricTrack } from '@/lib/tracks';
import RubyText from './RubyText';
import { useI18n } from './I18nProvider';

type Song = { id: string; title: string; creatorName: string; hasGuide: boolean; lyrics: LyricLine[]; lang: string; titles?: Record<string, string>; tracks?: LyricTrack[]; parts?: Record<string, unknown> };
type Props = { sessionId: string; view: 'overlay' | 'screen'; audio: boolean; offsetMs: number };

const START_LEAD = 0.12; // seconds the follower's audio needs to start; seek slightly ahead

export default function LiveView({ sessionId, view, audio, offsetMs }: Props) {
  const { t, locale } = useI18n();
  const [song, setSong] = useState<Song | null>(null);
  const [lv, setLv] = useState({ track: 'original', sub: null as string | null, pron: false });
  const [conn, setConn] = useState<'connecting' | 'ok' | 'lost' | 'missing'>('connecting');
  const [needTap, setNeedTap] = useState(false);
  const state = useRef<LiveState>(IDLE);
  const offset = useRef(0);
  const engine = useRef<KaraokeEngine | null>(null);
  const songRef = useRef<Song | null>(null);
  const lineEls = useRef<HTMLDivElement[]>([]);
  const countRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

  const lines = useMemo(() => (song ? buildView({ ...song, lang: song.lang ?? 'en' }, lv) : null), [song, lv]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  // clock sync now and every minute
  useEffect(() => {
    let stop = false;
    const sync = async () => {
      const samples = [];
      for (let i = 0; i < 5; i++) {
        const sent = Date.now();
        try { const r = await fetch('/api/live/time', { cache: 'no-store' }); const { now } = await r.json(); samples.push({ sent, received: Date.now(), server: now }) } catch { /* retry next round */ }
      }
      if (!stop && samples.length) offset.current = clockOffset(samples);
    };
    sync();
    const tm = setInterval(sync, 60_000);
    return () => { stop = true; clearInterval(tm) };
  }, []);

  // state stream
  useEffect(() => {
    const es = new EventSource(`/api/live/sessions/${sessionId}/events`);
    es.addEventListener('state', ev => {
      const s = JSON.parse((ev as MessageEvent).data) as LiveState;
      if (s.rev < state.current.rev) return;
      state.current = s;
      setConn('ok');
      setLv(v => (v.track === s.track && v.sub === s.sub && v.pron === s.pron ? v : { track: s.track ?? 'original', sub: s.sub ?? null, pron: !!s.pron }));
      if (s.songId && s.songId !== songRef.current?.id) loadSong(s.songId);
      follow();
    });
    es.addEventListener('ping', () => setConn('ok'));
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) { setConn('missing'); return }
      setConn('lost');
    };
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  async function loadSong(id: string) {
    const r = await fetch(`/api/songs/${id}?full=1`);
    if (!r.ok) return;
    const s = (await r.json()) as Song;
    songRef.current = s;
    lineEls.current = [];
    engine.current?.dispose();
    engine.current = audio ? new KaraokeEngine({ urlFor: (stem, k, r) => mediaUrl(s.id, stem, k, r), hasGuide: s.hasGuide, parts: Object.keys(s.parts ?? {}) }) : null;
    setSong(s);
    follow();
  }

  /** Bring the follower's audio in line with the controller. */
  async function follow() {
    const e = engine.current;
    if (!e || syncing.current || !songRef.current) return;
    syncing.current = true;
    try {
      const s = state.current;
      if (e.key !== s.key) await e.setKey(s.key);
      if (e.rate !== (s.rate || 1)) await e.setRate(s.rate || 1);
      if (e.part !== (s.part ?? null)) await e.setPart(s.part ?? null);
      if (e.guideOn !== s.guide) e.setGuide(s.guide);
      if (s.playing) {
        if (!e.duration) await e.prepare();
        const target = positionAt(s, Date.now() + offset.current);
        if (!e.playing) { await e.seek(target + START_LEAD); await e.play() }
        else if (needsResync(e.audiblePosition(), target)) await e.seek(target + START_LEAD);
        setNeedTap(false);
      } else if (e.playing) {
        e.pause();
      }
    } catch {
      setNeedTap(true); // browser blocked autoplay; OBS browser sources don't
    } finally { syncing.current = false }
  }

  // render loop: DOM classes only
  useEffect(() => {
    let raf = 0, lastLine = -2, lastSyl = -2, lastResync = 0, lastLines: unknown = null;
    const loop = () => {
      const l = linesRef.current;
      if (l) {
        const now = Date.now() + offset.current;
        const tt = (engine.current?.playing ? engine.current.position() : positionAt(state.current, now)) - offsetMs / 1000;
        const li = lineAt(l.lyrics, tt);
        const syl = li < 0 ? -1 : l.lyrics[li].syllables.findLastIndex(x => x.start <= tt);
        if (li !== lastLine || syl !== lastSyl || l !== lastLines) {
          lineEls.current.forEach((el, i) => {
            if (!el) return;
            el.hidden = !(li < 0 ? i === 0 : i === li || i === li + 1);
            el.className = 'live-group' + (i === li ? ' now' : ' next');
            el.querySelectorAll<HTMLSpanElement>('.syl').forEach((sp, j) => {
              sp.className = i < li ? 'syl done' : i > li ? 'syl' : j < syl ? 'syl done' : j === syl ? 'syl on' : 'syl';
            });
          });
          lastLine = li; lastSyl = syl; lastLines = l;
        }
        const first = l.lyrics[0]?.start ?? 0;
        if (countRef.current) countRef.current.textContent = state.current.playing && tt < first ? t('player.intro', { n: Math.ceil(first - tt) }) : '';
        if (engine.current && state.current.playing && now - lastResync > 2000) { lastResync = now; follow() }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsetMs]);

  useEffect(() => () => engine.current?.dispose(), []);

  return (
    <div className={`live-root ${view === 'overlay' ? 'live-overlay' : 'live-screen'}`}>
      {view === 'screen' && song && (
        <div className="live-head"><b>{t('brand')}</b><span>{titleIn(song, locale)} · {creatorLabel(song.creatorName).name}</span></div>
      )}
      <div className="live-countin" ref={countRef} />
      <div className="live-lines">
        {lines?.lyrics.map((line, i) => (
          <div key={`${song!.id}-${lv.track}-${i}`} className="live-group" hidden={i > 0} ref={el => { if (el) lineEls.current[i] = el }}>
            <div className="live-line" lang={lines.lang}>
              {line.syllables.map((s, j) => <span key={j}><span className="syl"><RubyText text={s.text} reading={lv.pron} /></span>{s.space ? ' ' : ''}</span>)}
            </div>
            {lines.pron[i] && <div className="live-pron">{lines.pron[i]}</div>}
            {lines.sub[i] && <div className="live-sub" lang={lines.subLang ?? undefined}><RubyText text={lines.sub[i]!} reading={lv.pron} /></div>}
          </div>
        ))}
        {!song && view === 'screen' && <div className="live-line now" style={{ fontSize: '3vw' }}>{t('view.waiting')}</div>}
      </div>
      <div className={`live-status${conn !== 'ok' || needTap ? ' alert' : ''}`}>
        {conn === 'connecting' && t('view.connecting')}
        {conn === 'lost' && t('view.lost')}
        {conn === 'missing' && t('view.missing')}
        {needTap && <button onClick={() => { setNeedTap(false); follow() }}>{t('view.soundOn')}</button>}
        {view === 'screen' && <button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>{t('view.fullscreen')}</button>}
      </div>
    </div>
  );
}
