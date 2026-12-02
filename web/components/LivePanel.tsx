'use client';
import { useEffect, useRef, useState } from 'react';
import type { KaraokeEngine } from '@/lib/audio/engine';
import { drawFrame, type FrameLabels } from '@/lib/live/canvas';
import { PLATFORMS, type Platform } from '@/lib/live/destinations';
import { clockOffset } from '@/lib/live/timeline';
import { plainSub, type LyricView, type ViewLines } from '@/lib/lyric-view';
import { creatorLabel } from '@/lib/display';
import { AvatarDriver, LevelMeter } from '@/lib/avatar/driver';
import { DEFAULT_LOOK, isLook, type AvatarLook } from '@/lib/avatar/draw';
import type { FaceTracker } from '@/lib/avatar/face';
import AvatarPicker from './AvatarPicker';
import { useI18n } from './I18nProvider';

type SongMeta = { id: string; title: string; creatorName: string; melody?: { t: number; d: number }[] };
const AVATAR_KEY = 'cy:avatar';
type Props = { engine: KaraokeEngine | null; view: LyricView; lines: ViewLines; song: SongMeta; host: { signedIn: boolean; canHost: boolean } };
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

type Sess = { session: Session | null; ensure: () => Promise<Session | null>; err: string };

export default function LivePanel(props: Props) {
  const { t } = useI18n();
  const { engine, song, view } = props;
  const [session, setSession] = useState<Session | null>(null);
  const [err, setErr] = useState('');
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

  async function ensure(): Promise<Session | null> {
    if (session) return session;
    setErr('');
    const r = await fetch('/api/live/sessions', { method: 'POST' });
    if (!r.ok) { setErr(t('live.obs.createFail')); return null }
    const s = await r.json() as Session;
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) } catch { /* ok */ }
    setSession(s);
    return s;
  }

  const sess: Sess = { session, ensure, err };
  return (
    <details className="panel live-panel">
      <summary><b>{t('live.title')}</b> <span className="note">{t('live.summary')}</span></summary>
      <div className="stack" style={{ marginTop: 12, gap: 20 }}>
        {!props.host.signedIn && <p className="banner">{t('auth.neededLive')} <a href={`/signin?next=${encodeURIComponent(`/sing/${song.id}`)}`}>{t('auth.signin')}</a></p>}
        {props.host.signedIn && !props.host.canHost && <p className="banner">{t('auth.churchPlanLive')} <a href="/pricing">{t('nav.pricing')} →</a></p>}
        <ObsSection {...props} sess={sess} />
        <StreamSection {...props} sess={sess} />
      </div>
    </details>
  );
}

/* ---------------- OBS overlay / projector (session sync) ---------------- */
function ObsSection(props: Props & { sess: Sess }) {
  const { sess } = props;
  const { t } = useI18n();
  const { session, err } = sess;
  const [copied, setCopied] = useState('');
  const create = () => { sess.ensure() };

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
        <div><button onClick={create} disabled={!props.host.signedIn}>{t('live.obs.create')}</button></div>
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

function StreamSection({ engine, song, lines, sess, host }: Props & { sess: Sess }) {
  const { t } = useI18n();
  const [dests, setDests] = useState<Record<Platform, Dest>>({
    youtube: { on: false, key: '', url: '' }, facebook: { on: false, key: '', url: '' },
    twitch: { on: false, key: '', url: '' }, custom: { on: false, key: '', url: '' },
  });
  const [mic, setMic] = useState(true);
  // our own platform: a watch page with per-viewer lyrics, tips and replay
  const [roomOn, setRoomOn] = useState(true);
  const [roomTitle, setRoomTitle] = useState('');
  const [roomVis, setRoomVis] = useState<'public' | 'invite'>('public');
  const [room, setRoom] = useState<{ id: string; inviteKey: string | null } | null>(null);
  const [copiedWatch, setCopiedWatch] = useState(false);
  // scheduled rooms of my church: start one of those instead of a new room
  const [mine, setMine] = useState<{ id: string; title: string; scheduledAt: string; inviteKey: string | null }[]>([]);
  const [attachId, setAttachId] = useState('');
  useEffect(() => {
    if (!roomOn || !host.signedIn) return;
    fetch('/api/rooms/mine').then(r => (r.ok ? r.json() : [])).then(setMine).catch(() => {});
  }, [roomOn, host.signedIn]);
  const [micLatency, setMicLatency] = useState(40);
  const [state, setState] = useState<'idle' | 'connecting' | 'live' | 'stopping'>('idle');
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const run = useRef<{ stop: () => void } | null>(null);
  const frame = useRef({ song, lines, t });
  frame.current = { song, lines, t };
  // character instead of the singer's face (opt-in; settings stay in this browser)
  const [avatarOn, setAvatarOn] = useState(false);
  const [look, setLook] = useState<AvatarLook>(DEFAULT_LOOK);
  const [drive, setDrive] = useState<'voice' | 'camera'>('voice');
  const [camState, setCamStateRaw] = useState<'off' | 'starting' | 'on' | 'noface'>('off');
  const camRef = useRef(camState);
  const setCamState = (v: typeof camState) => { if (camRef.current !== v) { camRef.current = v; setCamStateRaw(v) } };
  const avatarRef = useRef({ on: avatarOn, look });
  avatarRef.current = { on: avatarOn, look };
  const driver = useRef(new AvatarDriver());
  const face = useRef<FaceTracker | null>(null);
  const meter = useRef<LevelMeter | null>(null);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(AVATAR_KEY) ?? 'null'); if (s) { setAvatarOn(!!s.on); if (isLook(s.look)) setLook(s.look); if (s.drive === 'voice') setDrive('voice') } } catch { /* private mode */ }
  }, []);
  useEffect(() => { try { localStorage.setItem(AVATAR_KEY, JSON.stringify({ on: avatarOn, look, drive: 'voice' })) } catch { /* ok */ } }, [avatarOn, look]);
  // Camera tracking runs only while chosen; never remembered as on, so it always needs a fresh click.
  useEffect(() => {
    if (!(avatarOn && drive === 'camera')) { face.current?.stop(); face.current = null; setCamState('off'); return }
    let cancelled = false;
    setCamState('starting');
    import('@/lib/avatar/face').then(m => m.startFaceTracker()).then(ft => {
      if (cancelled) { ft.stop(); return }
      face.current = ft; setCamState('on');
    }).catch(() => { if (!cancelled) { setErr(t('avatar.cameraFail')); setDrive('voice') } });
    return () => { cancelled = true; face.current?.stop(); face.current = null };
  }, [avatarOn, drive, t]);
  useEffect(() => () => { face.current?.stop(); meter.current?.dispose() }, []);

  useEffect(() => () => run.current?.stop(), []);

  const draw = (ctx: CanvasRenderingContext2D, live: boolean) => {
    const { song: s, lines: l, t: tt } = frame.current;
    const key = engine?.key ?? 0;
    const labels: FrameLabels = {
      brand: tt('brand'), live: tt('live.badge'), intro: n => tt('player.intro', { n }),
      meta: `${creatorLabel(s.creatorName).name} · ${tt('player.key')} ${key > 0 ? `+${key}` : key}`,
    };
    const av = avatarRef.current;
    let avatar = null;
    if (av.on) {
      const fs = face.current?.read() ?? null;
      if (face.current) setCamState(fs ? 'on' : 'noface');
      const pose = driver.current.update(performance.now(), engine?.playing ? engine.position() : null, { face: fs, level: meter.current ? meter.current.rms() : null, notes: s.melody });
      avatar = { look: av.look, pose };
    }
    drawFrame(ctx, RES.w, RES.h, { title: s.title, lyrics: l.lyrics, t: engine?.position() ?? 0, live, labels, sub: plainSub(l), pron: l.pron, avatar });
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
    if (!chosen.length && !roomOn) { setErr(t('live.stream.pickOne')); return }
    for (const p of chosen) if (!dests[p].key.trim()) { setErr(t('live.stream.needKey', { platform: t(`live.platform.${p}`) })); return }
    if (typeof MediaRecorder === 'undefined' || !pickMime()) { setErr(t('live.stream.unsupported')); return }
    setState('connecting');

    let ws: WebSocket | null = null, rec: MediaRecorder | null = null, worker: Worker | null = null;
    let audio: ReturnType<KaraokeEngine['captureStream']> | null = null;
    let endRoom: (() => void) | null = null;
    const stop = () => {
      endRoom?.(); endRoom = null;
      worker?.terminate(); worker = null;
      if (rec && rec.state !== 'inactive') rec.stop();
      audio?.dispose(); audio = null;
      meter.current?.dispose(); meter.current = null;
      if (ws && ws.readyState <= 1) ws.close();
      run.current = null;
      setState('idle');
    };
    run.current = { stop };

    try {
      // open (or reuse) the room on our platform first; the relay token is bound to it
      let roomId: string | undefined, ctl: string | undefined;
      if (roomOn) {
        const se = await sess.ensure();
        if (!se) throw new Error(t('live.obs.createFail'));
        ctl = se.controlToken;
        const rr = attachId
          ? await fetch(`/api/rooms/${attachId}/attach`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${se.controlToken}` }, body: JSON.stringify({ sessionId: se.id }) })
          : await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${se.controlToken}` }, body: JSON.stringify({ title: roomTitle.trim() || song.title, visibility: roomVis, sessionId: se.id }) });
        const rj = await rr.json();
        if (!rr.ok) throw new Error(rj.error);
        roomId = rj.id;
        setRoom({ id: rj.id, inviteKey: rj.inviteKey });
      }
      const tr = await fetch('/api/live/relay-token', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(ctl ? { Authorization: `Bearer ${ctl}` } : {}) }, body: JSON.stringify({ roomId }) });
      const tj = await tr.json();
      if (!tr.ok) throw new Error(tj.error);

      let micStream: MediaStream | undefined;
      if (mic) {
        try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) }
        catch { throw new Error(t('live.stream.micBlocked')) }
      }
      // the character's mouth follows a separate echo-cancelled copy of the mic, so the backing track doesn't move it
      if (avatarRef.current.on && mic) {
        try { meter.current = new LevelMeter(engine.audioContext(), await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } })) } catch { /* falls back to the melody */ }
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
          if (roomId && ctl) endRoom = () => { fetch(`/api/rooms/${roomId}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctl}` }, body: JSON.stringify({ status: 'ended' }), keepalive: true }).catch(() => {}) };
          if (roomId && ctl) fetch(`/api/rooms/${roomId}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctl}` }, body: JSON.stringify({ status: 'live' }) }).catch(() => {});
          setStatus(t('live.stream.liveTo', { to: (m.outputs as string[]).map(p => t(`live.platform.${p}`)).join(', ') }));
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
      <div className="avatar-box">
        <button type="button" className="switch" aria-pressed={avatarOn} onClick={() => setAvatarOn(!avatarOn)} disabled={state !== 'idle'}>
          <span className="dot" aria-hidden="true" />{t('avatar.toggle')}
        </button>
        <p className="note">{t('avatar.lede')}</p>
        {avatarOn && (
          <>
            <AvatarPicker look={look} onChange={setLook} disabled={state !== 'idle'} />
            <div className="stack" role="radiogroup" aria-label={t('avatar.drive')} style={{ gap: 6 }}>
              <label className="radio"><input type="radio" checked={drive === 'voice'} onChange={() => setDrive('voice')} disabled={state !== 'idle'} />
                <span><b>{t('avatar.drive.voice')}</b><small>{t('avatar.drive.voiceHelp')}</small></span></label>
              <label className="radio"><input type="radio" checked={drive === 'camera'} onChange={() => setDrive('camera')} disabled={state !== 'idle'} />
                <span><b>{t('avatar.drive.camera')}</b><small>{t('avatar.drive.cameraHelp')}</small></span></label>
            </div>
            {drive === 'camera' && camState === 'starting' && <p className="note" role="status">{t('avatar.cameraStarting')}</p>}
            {drive === 'camera' && camState === 'noface' && <p className="note" role="status">{t('avatar.noFace')}</p>}
            {drive === 'camera' && camState === 'on' && <p className="ok" role="status">{t('avatar.cameraOn')}</p>}
          </>
        )}
      </div>
      <div className="room-box">
        <label className="check"><input type="checkbox" checked={roomOn} onChange={e => setRoomOn(e.target.checked)} disabled={state !== 'idle'} /> <b>{t('room.toggle')}</b></label>
        <p className="note">{t('room.lede')}</p>
        {roomOn && (
          <div className="stack" style={{ gap: 8 }}>
            {mine.length > 0 && (
              <label htmlFor="roomPick">{t('room.pick')}
                <select id="roomPick" value={attachId} onChange={e => setAttachId(e.target.value)} disabled={state !== 'idle'}>
                  <option value="">{t('room.pickNew')}</option>
                  {mine.map(r => <option key={r.id} value={r.id}>{new Date(r.scheduledAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {r.title}</option>)}
                </select>
              </label>
            )}
            {!attachId && <>
            <label htmlFor="roomTitle">{t('room.title')}<input id="roomTitle" value={roomTitle} onChange={e => setRoomTitle(e.target.value)} placeholder={song.title} disabled={state !== 'idle'} maxLength={100} /></label>
            <div className="row" role="radiogroup" aria-label={t('room.visibility')}>
              <label className="radio" style={{ flex: '1 1 200px' }}><input type="radio" checked={roomVis === 'public'} onChange={() => setRoomVis('public')} disabled={state !== 'idle'} /><span><b>{t('room.public')}</b><small>{t('room.publicHelp')}</small></span></label>
              <label className="radio" style={{ flex: '1 1 200px' }}><input type="radio" checked={roomVis === 'invite'} onChange={() => setRoomVis('invite')} disabled={state !== 'idle'} /><span><b>{t('room.invite')}</b><small>{t('room.inviteHelp')}</small></span></label>
            </div>
            </>}
            {room && (() => {
              const url = `${window.location.origin}/watch/${room.id}${room.inviteKey ? `?k=${room.inviteKey}` : ''}`;
              return (
                <div className="stack" style={{ gap: 4 }}>
                  <span className="eyebrow">{t('room.watchLink')}</span>
                  <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <input readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label={t('room.watchLink')} />
                    <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopiedWatch(true); setTimeout(() => setCopiedWatch(false), 1500) } catch { /* select instead */ } }}>{copiedWatch ? t('common.copied') : t('common.copy')}</button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
      <p className="eyebrow">{t('room.alsoTo')}</p>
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
          ? <button className="primary" onClick={start} disabled={!engine || !host.canHost}>{t('live.stream.start')}</button>
          : <button onClick={() => { setState('stopping'); run.current?.stop() }}>{t('live.stream.stop')}</button>}
        {state === 'connecting' && <span className="note">{t('live.stream.connecting')}</span>}
      </div>
      {status && <p className="ok" role="status">{status}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="note">{t('live.stream.tip')}</p>
    </section>
  );
}
