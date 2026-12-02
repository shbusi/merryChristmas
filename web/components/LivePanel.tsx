'use client';
import { useEffect, useRef, useState } from 'react';
import type { KaraokeEngine } from '@/lib/audio/engine';
import { drawFrame, type FrameLabels } from '@/lib/live/canvas';
import { PLATFORMS, type Platform } from '@/lib/live/destinations';
import { clockOffset } from '@/lib/live/timeline';
import { plainSub, type LyricView, type ViewLines } from '@/lib/lyric-view';
import { creatorLabel } from '@/lib/display';
import { useI18n } from './I18nProvider';

type SongMeta = { id: string; title: string; creatorName: string };
type Props = { engine: KaraokeEngine | null; view: LyricView; lines: ViewLines; song: SongMeta };
type Session = { id: string; controlToken: string };
const SESSION_KEY = 'cy:live';

async function syncClock(): Promise<number> {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const sent = Date.now();
    const r = await fetch('/api/live/time', { cache: 'no-store' });
    const { now } = await r.json();
    samples.push({ sent, received: Date.now(), server: now });
  }
  return clockOffset(samples);
}

export default function LivePanel(props: Props) {
  const { t } = useI18n();
  return (
    <details className="panel live-panel">
      <summary><b>{t('live.title')}</b> <span className="note">{t('live.summary')}</span></summary>
      <div className="stack" style={{ marginTop: 12, gap: 20 }}>
        <ObsSection {...props} />
        <StreamSection {...props} />
      </div>
    </details>
  );
}

/* ---------------- OBS overlay / projector (session sync) ---------------- */
function ObsSection({ engine, song, view }: Props) {
  const { t } = useI18n();
  const [session, setSession] = useState<Session | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');
  const offset = useRef(0);
  const viewRef = useRef(view);
  viewRef.current = view;

  useEffect(() => {
    try { const s = sessionStorage.getItem(SESSION_KEY); if (s) setSession(JSON.parse(s)) } catch { /* private mode */ }
  }, []);

  // Mirror the engine's state (and lyric view) to the session on every change + a heartbeat that re-anchors drift.
  useEffect(() => {
    if (!session || !engine) return;
    let alive = true;
    const push = () => {
      if (!alive) return;
      const v = viewRef.current;
      fetch(`/api/live/sessions/${session.id}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.controlToken}` },
        body: JSON.stringify({ songId: song.id, key: engine.key, guide: engine.guideOn, playing: engine.playing, position: engine.audiblePosition(), track: v.track, sub: v.sub, pron: v.pron, rate: engine.rate, part: engine.part, at: Date.now() + offset.current }),
      }).then(r => { if (r.status === 403 || r.status === 404) { setErr(t('live.obs.expired')); setSession(null); try { sessionStorage.removeItem(SESSION_KEY) } catch { /* ok */ } } }).catch(() => {});
    };
    syncClock().then(o => { offset.current = o; push() }).catch(push);
    const unsub = engine.onChange(push);
    const hb = setInterval(() => { if (engine.playing) push() }, 3000);
    return () => { alive = false; unsub(); clearInterval(hb) };
  }, [session, engine, song.id, view, t]);

  async function create() {
    setErr('');
    const r = await fetch('/api/live/sessions', { method: 'POST' });
    if (!r.ok) { setErr(t('live.obs.createFail')); return }
    const s = await r.json();
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) } catch { /* ok */ }
    setSession(s);
  }

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const links = session ? [
    [t('live.obs.overlay'), `${origin}/live/${session.id}?view=overlay`, t('live.obs.overlayHelp')],
    [t('live.obs.screen'), `${origin}/live/${session.id}?view=screen`, t('live.obs.screenHelp')],
    [t('live.obs.audio'), `${origin}/live/${session.id}?view=overlay&audio=1`, t('live.obs.audioHelp')],
  ] : [];

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1500) } catch { setCopied('') }
  }

  return (
    <section className="stack" style={{ gap: 10 }}>
      <h3>{t('live.obs.title')}</h3>
      <p className="note">{t('live.obs.lede')}</p>
      {!session ? (
        <div><button onClick={create}>{t('live.obs.create')}</button></div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <p className="ok">{t('live.obs.connected', { id: session.id })}</p>
          {links.map(([label, url, help]) => (
            <div key={url} className="stack" style={{ gap: 4 }}>
              <span className="eyebrow">{label}</span>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label={label} />
                <button onClick={() => copy(url)}>{copied === url ? t('common.copied') : t('common.copy')}</button>
              </div>
              <span className="note">{help}</span>
            </div>
          ))}
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </section>
  );
}

/* ---------------- Direct RTMP streaming via relay ---------------- */
type Dest = { on: boolean; key: string; url: string };
const RES = { w: 1280, h: 720, fps: 30 };

function pickMime(): string {
  for (const m of ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) if (MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

function StreamSection({ engine, song, lines }: Props) {
  const { t } = useI18n();
  const [dests, setDests] = useState<Record<Platform, Dest>>({
    youtube: { on: true, key: '', url: '' }, facebook: { on: false, key: '', url: '' },
    twitch: { on: false, key: '', url: '' }, custom: { on: false, key: '', url: '' },
  });
  const [mic, setMic] = useState(true);
  const [micLatency, setMicLatency] = useState(40);
  const [state, setState] = useState<'idle' | 'connecting' | 'live' | 'stopping'>('idle');
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const frame = useRef({ song, lines, t });
  frame.current = { song, lines, t };

  useEffect(() => () => run.current?.stop(), []);

  const draw = (ctx: CanvasRenderingContext2D, live: boolean) => {
    const { song: s, lines: l, t: tt } = frame.current;
    const key = engine?.key ?? 0;
    const labels: FrameLabels = {
      brand: tt('brand'), live: tt('live.badge'), intro: n => tt('player.intro', { n }),
      meta: `${creatorLabel(s.creatorName).name} · ${tt('player.key')} ${key > 0 ? `+${key}` : key}`,
    };
    drawFrame(ctx, RES.w, RES.h, { title: s.title, lyrics: l.lyrics, t: engine?.position() ?? 0, live, labels, sub: plainSub(l), pron: l.pron });
  };

  // Live preview of the stream picture (also the canvas we capture).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    const tick = () => { if (state === 'idle' || state === 'stopping') draw(ctx, false); raf = requestAnimationFrame(tick) };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, state]);

  const set = (p: Platform, patch: Partial<Dest>) => setDests(d => ({ ...d, [p]: { ...d[p], ...patch } }));
  const relayMsg = (m: { code?: string; detail?: string }) => (m.code ? t(`err.${m.code}`, { detail: m.detail ?? '' }) : '');

  async function start() {
    setErr(''); setStatus('');
    if (!engine || !canvasRef.current) return;
    const chosen = (Object.keys(dests) as Platform[]).filter(p => dests[p].on);
    if (!chosen.length) { setErr(t('live.stream.pickOne')); return }
    for (const p of chosen) if (!dests[p].key.trim()) { setErr(t('live.stream.needKey', { platform: t(`live.platform.${p}`) })); return }
    if (typeof MediaRecorder === 'undefined' || !pickMime()) { setErr(t('live.stream.unsupported')); return }
    setState('connecting');

    let ws: WebSocket | null = null, rec: MediaRecorder | null = null, worker: Worker | null = null;
    let audio: ReturnType<KaraokeEngine['captureStream']> | null = null;
    const stop = () => {
      worker?.terminate(); worker = null;
      if (rec && rec.state !== 'inactive') rec.stop();
      audio?.dispose(); audio = null;
      if (ws && ws.readyState <= 1) ws.close();
      run.current = null;
      setState('idle');
    };
    run.current = { stop };

    try {
      const tr = await fetch('/api/live/relay-token', { method: 'POST' });
      const tj = await tr.json();
      if (!tr.ok) throw new Error(tj.error);

      let micStream: MediaStream | undefined;
      if (mic) {
        try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) }
        catch { throw new Error(t('live.stream.micBlocked')) }
      }
      audio = engine.captureStream({ mic: micStream, micLatencyS: micLatency / 1000 });

      // Draw frames from a worker timer: rAF stops in background tabs, which would freeze the stream.
      const c = canvasRef.current!;
      const ctx = c.getContext('2d')!;
      worker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.round(1000 / RES.fps)})`], { type: 'text/javascript' })));
      worker.onmessage = () => draw(ctx, true);
      const media = new MediaStream([...c.captureStream(RES.fps).getVideoTracks(), ...audio.stream.getAudioTracks()]);

      ws = new WebSocket(tj.url);
      ws.binaryType = 'arraybuffer';
      await new Promise<void>((res, rej) => { ws!.onopen = () => res(); ws!.onerror = () => rej(new Error(t('live.stream.relayDown'))) });
      ws.send(JSON.stringify({
        type: 'start', token: tj.token,
        destinations: chosen.map(p => ({ platform: p, key: dests[p].key.trim(), url: p === 'custom' ? dests[p].url.trim() : undefined })),
      }));
      ws.onmessage = ev => {
        const m = JSON.parse(String(ev.data));
        if (m.type === 'ready') {
          rec = new MediaRecorder(media, { mimeType: pickMime(), videoBitsPerSecond: 3_000_000, audioBitsPerSecond: 160_000 });
          rec.ondataavailable = e => { if (e.data.size && ws?.readyState === 1) e.data.arrayBuffer().then(b => ws?.send(b)) };
          rec.start(250);
          setState('live');
          setStatus(t('live.stream.liveTo', { to: (m.outputs as Platform[]).map(p => t(`live.platform.${p}`)).join(', ') }));
        } else if (m.type === 'status') {
          setStatus(t('live.stream.status', { time: m.time, fps: m.fps, bitrate: m.bitrate }));
        } else if (m.type === 'warning') {
          setErr(relayMsg(m));
        } else if (m.type === 'error' || m.type === 'ended') {
          const msg = relayMsg(m);
          if (msg) setErr(msg);
          stop();
        }
      };
      ws.onclose = () => { if (run.current) { setErr(e => e || t('live.stream.closed')); stop() } };
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('live.stream.startFail'));
      stop();
    }
  }

  return (
    <section className="stack" style={{ gap: 10 }}>
      <h3>{t('live.stream.title')}</h3>
      <p className="note">{t('live.stream.lede')}</p>
      <canvas ref={canvasRef} width={RES.w} height={RES.h} style={{ width: '100%', maxWidth: 640, aspectRatio: '16 / 9', borderRadius: 10, border: '1px solid var(--line)' }} aria-label={t('live.stream.preview')} />
      <div className="stack" style={{ gap: 8 }}>
        {(Object.keys(PLATFORMS) as Platform[]).map(p => (
          <div key={p} className="stack" style={{ gap: 4 }}>
            <label className="check"><input type="checkbox" checked={dests[p].on} onChange={e => set(p, { on: e.target.checked })} disabled={state !== 'idle'} /> {t(`live.platform.${p}`)}</label>
            {dests[p].on && (
              <div className="stack" style={{ gap: 4, paddingLeft: 26 }}>
                {p === 'custom' && <input placeholder="rtmp://…/app" value={dests[p].url} onChange={e => set(p, { url: e.target.value })} disabled={state !== 'idle'} aria-label={t('live.stream.serverUrl')} />}
                <input type="password" autoComplete="off" placeholder={t('live.stream.key')} value={dests[p].key} onChange={e => set(p, { key: e.target.value })} disabled={state !== 'idle'} aria-label={t('live.stream.keyFor', { platform: t(`live.platform.${p}`) })} />
                <span className="note">{t(`live.platform.${p}.help`)} {t('live.stream.notSaved')}</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={mic} onChange={e => setMic(e.target.checked)} disabled={state !== 'idle'} /> {t('live.stream.mic')}</label>
      {mic && (
        <label>
          <span>{t('live.stream.micLatency', { ms: micLatency })}</span>
          <input type="range" min={0} max={200} step={5} value={micLatency} onChange={e => setMicLatency(Number(e.target.value))} disabled={state !== 'idle'} />
          <span className="note">{t('live.stream.micLatencyHelp')}</span>
        </label>
      )}
      <div className="row">
        {state === 'idle'
          ? <button className="primary" onClick={start} disabled={!engine}>{t('live.stream.start')}</button>
          : <button onClick={() => { setState('stopping'); run.current?.stop() }}>{t('live.stream.stop')}</button>}
        {state === 'connecting' && <span className="note">{t('live.stream.connecting')}</span>}
      </div>
      {status && <p className="ok" role="status">{status}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="note">{t('live.stream.tip')}</p>
    </section>
  );
}
