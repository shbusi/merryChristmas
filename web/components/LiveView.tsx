'use client';
// Follower screen for a live session: OBS overlay (transparent) or projector/TV screen.
// Follows the controller's clock; with audio=1 it also plays the MR itself in sync.
import { useEffect, useRef, useState } from 'react';
import { KaraokeEngine } from '@/lib/audio/engine';
import { lineAt, type LyricLine } from '@/lib/lyrics';
import { mediaUrl } from '@/lib/media-url';
import { clockOffset, IDLE, needsResync, positionAt, type LiveState } from '@/lib/live/timeline';

type Song = { id: string; title: string; creatorName: string; hasGuide: boolean; lyrics: LyricLine[] };
type Props = { sessionId: string; view: 'overlay' | 'screen'; audio: boolean; offsetMs: number };

const START_LEAD = 0.12; // seconds the follower's audio needs to start; seek slightly ahead

export default function LiveView({ sessionId, view, audio, offsetMs }: Props) {
  const [song, setSong] = useState<Song | null>(null);
  const [conn, setConn] = useState<'connecting' | 'ok' | 'lost' | 'missing'>('connecting');
  const [needTap, setNeedTap] = useState(false);
  const state = useRef<LiveState>(IDLE);
  const offset = useRef(0);
  const engine = useRef<KaraokeEngine | null>(null);
  const songRef = useRef<Song | null>(null);
  const lineEls = useRef<HTMLDivElement[]>([]);
  const countRef = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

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
    const t = setInterval(sync, 60_000);
    return () => { stop = true; clearInterval(t) };
  }, []);

  // state stream
  useEffect(() => {
    const es = new EventSource(`/api/live/sessions/${sessionId}/events`);
    es.addEventListener('state', ev => {
      const s = JSON.parse((ev as MessageEvent).data) as LiveState;
      if (s.rev < state.current.rev) return;
      state.current = s;
      setConn('ok');
      if (s.songId && s.songId !== songRef.current?.id) loadSong(s.songId);
      follow();
    });
    es.addEventListener('ping', () => setConn('ok'));
    es.onerror = () => {
      // 404 closes the stream for good; otherwise EventSource reconnects by itself.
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
    engine.current = audio ? new KaraokeEngine({ urlFor: (stem, k) => mediaUrl(s.id, stem, k), hasGuide: s.hasGuide }) : null;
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
    let raf = 0, lastLine = -2, lastSyl = -2, lastResync = 0;
    const loop = () => {
      const s = songRef.current;
      if (s) {
        const now = Date.now() + offset.current;
        const t = (engine.current?.playing ? engine.current.position() : positionAt(state.current, now)) - offsetMs / 1000;
        const li = lineAt(s.lyrics, t);
        const syl = li < 0 ? -1 : s.lyrics[li].syllables.findLastIndex(x => x.start <= t);
        if (li !== lastLine || syl !== lastSyl) {
          lineEls.current.forEach((el, i) => {
            if (!el) return;
            const show = li < 0 ? i === 0 : i === li || i === li + 1;
            el.hidden = !show;
            el.className = 'live-line' + (i === li ? ' now' : ' next');
            el.querySelectorAll<HTMLSpanElement>('.syl').forEach((sp, j) => {
              sp.className = i < li ? 'syl done' : i > li ? 'syl' : j < syl ? 'syl done' : j === syl ? 'syl on' : 'syl';
            });
          });
          lastLine = li; lastSyl = syl;
        }
        const first = s.lyrics[0]?.start ?? 0;
        if (countRef.current) countRef.current.textContent = state.current.playing && t < first ? `♪ 전주 · ${Math.ceil(first - t)}` : '';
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
        <div className="live-head"><b>찬양방</b><span>{song.title} · {song.creatorName.replace(/^예시:\s*/, '')}</span></div>
      )}
      <div className="live-countin" ref={countRef} />
      <div className="live-lines">
        {song?.lyrics.map((line, i) => (
          <div key={`${song.id}-${i}`} className="live-line" hidden={i > 0} ref={el => { if (el) lineEls.current[i] = el }}>
            {line.syllables.map((s, j) => <span key={j}><span className="syl">{s.text}</span>{s.space ? ' ' : ''}</span>)}
          </div>
        ))}
        {!song && view === 'screen' && <div className="live-line now" style={{ fontSize: '3vw' }}>찬양 인도자가 곡을 고르면 가사가 여기에 나타납니다</div>}
      </div>
      <div className={`live-status${conn !== 'ok' || needTap ? ' alert' : ''}`}>
        {conn === 'connecting' && '연결 중…'}
        {conn === 'lost' && '연결이 끊겨 다시 연결하는 중…'}
        {conn === 'missing' && '방송 세션을 찾을 수 없습니다. 링크를 다시 복사하세요.'}
        {needTap && <button onClick={() => { setNeedTap(false); follow() }}>소리 켜기</button>}
        {view === 'screen' && <button onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}>전체 화면</button>}
      </div>
    </div>
  );
}
