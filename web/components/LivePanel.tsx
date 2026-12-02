'use client';
import { useEffect, useRef, useState } from 'react';
import type { KaraokeEngine } from '@/lib/audio/engine';
import type { LyricLine } from '@/lib/lyrics';
import { drawFrame } from '@/lib/live/canvas';
import { PLATFORMS, type Platform } from '@/lib/live/destinations';
import { clockOffset } from '@/lib/live/timeline';

type Props = { engine: KaraokeEngine | null; song: { id: string; title: string; creatorName: string; lyrics: LyricLine[] } };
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

export default function LivePanel({ engine, song }: Props) {
  return (
    <details className="panel live-panel">
      <summary><b>방송 · 예배 화면에 연결</b> <span className="note">OBS 자막 · 프로젝터와 TV · YouTube, Facebook, Twitch 송출</span></summary>
      <div className="stack" style={{ marginTop: 12, gap: 20 }}>
        <ObsSection engine={engine} songId={song.id} />
        <StreamSection engine={engine} song={song} />
      </div>
    </details>
  );
}

/* ---------------- OBS overlay / projector (session sync) ---------------- */
function ObsSection({ engine, songId }: { engine: KaraokeEngine | null; songId: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');
  const offset = useRef(0);

  useEffect(() => {
    try { const s = sessionStorage.getItem(SESSION_KEY); if (s) setSession(JSON.parse(s)) } catch { /* private mode */ }
  }, []);

  // Mirror the engine's state to the session on every change + a heartbeat that re-anchors drift.
  useEffect(() => {
    if (!session || !engine) return;
    let alive = true;
    const push = () => {
      if (!alive) return;
      fetch(`/api/live/sessions/${session.id}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.controlToken}` },
        body: JSON.stringify({ songId, key: engine.key, guide: engine.guideOn, playing: engine.playing, position: engine.audiblePosition(), at: Date.now() + offset.current }),
      }).then(r => { if (r.status === 403 || r.status === 404) { setErr('방송 세션이 만료되었습니다. 새로 만드세요.'); setSession(null); try { sessionStorage.removeItem(SESSION_KEY) } catch {} } }).catch(() => {});
    };
    syncClock().then(o => { offset.current = o; push() }).catch(push);
    const unsub = engine.onChange(push);
    const hb = setInterval(() => { if (engine.playing) push() }, 3000);
    return () => { alive = false; unsub(); clearInterval(hb) };
  }, [session, engine, songId]);

  async function create() {
    setErr('');
    const r = await fetch('/api/live/sessions', { method: 'POST' });
    if (!r.ok) { setErr('세션을 만들지 못했습니다.'); return }
    const s = await r.json();
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) } catch { /* ok */ }
    setSession(s);
  }

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const links = session ? [
    ['OBS 자막 (투명 배경)', `${origin}/live/${session.id}?view=overlay`, 'OBS → 소스 추가 → 브라우저 → URL에 붙여넣기, 1920×1080'],
    ['프로젝터 · TV 큰 화면', `${origin}/live/${session.id}?view=screen`, '예배당 PC나 스마트 TV 브라우저에서 열고 전체 화면'],
    ['OBS 자막 + 반주 소리', `${origin}/live/${session.id}?view=overlay&audio=1`, 'OBS가 반주를 직접 재생합니다. "OBS를 통해 오디오 제어"를 켜세요'],
  ] : [];

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1500) } catch { setCopied('') }
  }

  return (
    <section className="stack" style={{ gap: 10 }}>
      <h3>OBS · 프로젝터 연결</h3>
      <p className="note">이 화면에서 재생, 일시정지, 키 변경을 하면 연결된 자막과 큰 화면이 같은 위치로 따라옵니다. 찬양팀 노트북은 리모컨이 되고, 예배당 화면과 방송 자막은 자동으로 넘어갑니다.</p>
      {!session ? (
        <div><button onClick={create}>방송 세션 만들기</button></div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <p className="ok">세션 {session.id} 연결됨 · 곡을 바꿔도 같은 세션이 유지됩니다</p>
          {links.map(([label, url, help]) => (
            <div key={url} className="stack" style={{ gap: 4 }}>
              <span className="eyebrow">{label}</span>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label={label} />
                <button onClick={() => copy(url)}>{copied === url ? '복사됨' : '복사'}</button>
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

function StreamSection({ engine, song }: Props) {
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
  const songRef = useRef(song);
  songRef.current = song;

  useEffect(() => () => run.current?.stop(), []);

  // Live preview of the stream picture (also the canvas we capture).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    const tick = () => {
      if (state === 'idle' || state === 'stopping') {
        const s = songRef.current;
        drawFrame(ctx, RES.w, RES.h, { title: s.title, creator: s.creatorName, lyrics: s.lyrics, t: engine?.position() ?? 0, keyLabel: fmtKey(engine?.key ?? 0), live: false });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, state]);

  const set = (p: Platform, patch: Partial<Dest>) => setDests(d => ({ ...d, [p]: { ...d[p], ...patch } }));

  async function start() {
    setErr(''); setStatus('');
    if (!engine || !canvasRef.current) return;
    const chosen = (Object.keys(dests) as Platform[]).filter(p => dests[p].on);
    if (!chosen.length) { setErr('송출할 플랫폼을 하나 이상 고르세요.'); return }
    for (const p of chosen) if (!dests[p].key.trim()) { setErr(`${PLATFORMS[p].label} 스트림 키를 입력하세요.`); return }
    if (typeof MediaRecorder === 'undefined' || !pickMime()) { setErr('이 브라우저는 직접 송출을 지원하지 않습니다. 크롬이나 엣지를 쓰거나 OBS 연결을 이용하세요.'); return }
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
        catch { throw new Error('마이크를 쓸 수 없습니다. 브라우저 권한을 확인하거나 마이크를 끄고 송출하세요.') }
      }
      audio = engine.captureStream({ mic: micStream, micLatencyS: micLatency / 1000 });

      // Draw frames from a worker timer: rAF stops in background tabs, which would freeze the stream.
      const c = canvasRef.current!;
      const ctx = c.getContext('2d')!;
      worker = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${Math.round(1000 / RES.fps)})`], { type: 'text/javascript' })));
      worker.onmessage = () => {
        const s = songRef.current;
        drawFrame(ctx, RES.w, RES.h, { title: s.title, creator: s.creatorName, lyrics: s.lyrics, t: engine.position(), keyLabel: fmtKey(engine.key), live: true });
      };
      const media = new MediaStream([...c.captureStream(RES.fps).getVideoTracks(), ...audio.stream.getAudioTracks()]);

      ws = new WebSocket(tj.url);
      ws.binaryType = 'arraybuffer';
      await new Promise<void>((res, rej) => { ws!.onopen = () => res(); ws!.onerror = () => rej(new Error('송출 중계 서버에 연결하지 못했습니다.')) });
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
          setStatus(`송출 중 → ${m.outputs.join(', ')}`);
        } else if (m.type === 'status') {
          setStatus(`송출 중 ${m.time} · ${m.fps}fps · ${m.bitrate}`);
        } else if (m.type === 'warning') {
          setErr(m.message);
        } else if (m.type === 'error' || m.type === 'ended') {
          if (m.message) setErr(m.message);
          stop();
        }
      };
      ws.onclose = () => { if (run.current) { setErr(e => e || '송출 연결이 끊겼습니다.'); stop() } };
    } catch (e) {
      setErr(e instanceof Error ? e.message : '송출을 시작하지 못했습니다.');
      stop();
    }
  }

  return (
    <section className="stack" style={{ gap: 10 }}>
      <h3>직접 송출 (RTMP)</h3>
      <p className="note">OBS 없이 이 브라우저에서 바로 방송합니다. 가사 화면과 반주, 마이크 소리를 섞어 여러 플랫폼에 동시에 보냅니다. 크롬이나 엣지를 권장합니다.</p>
      <canvas ref={canvasRef} width={RES.w} height={RES.h} style={{ width: '100%', maxWidth: 640, aspectRatio: '16 / 9', borderRadius: 10, border: '1px solid var(--line)' }} aria-label="송출 화면 미리보기" />
      <div className="stack" style={{ gap: 8 }}>
        {(Object.keys(PLATFORMS) as Platform[]).map(p => (
          <div key={p} className="stack" style={{ gap: 4 }}>
            <label className="check"><input type="checkbox" checked={dests[p].on} onChange={e => set(p, { on: e.target.checked })} disabled={state !== 'idle'} /> {PLATFORMS[p].label}</label>
            {dests[p].on && (
              <div className="stack" style={{ gap: 4, paddingLeft: 26 }}>
                {p === 'custom' && <input placeholder="rtmp://서버주소/app" value={dests[p].url} onChange={e => set(p, { url: e.target.value })} disabled={state !== 'idle'} aria-label="RTMP 서버 URL" />}
                <input type="password" autoComplete="off" placeholder="스트림 키" value={dests[p].key} onChange={e => set(p, { key: e.target.value })} disabled={state !== 'idle'} aria-label={`${PLATFORMS[p].label} 스트림 키`} />
                <span className="note">{PLATFORMS[p].help}. 키는 저장하지 않습니다.</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <label className="check"><input type="checkbox" checked={mic} onChange={e => setMic(e.target.checked)} disabled={state !== 'idle'} /> 마이크 소리 포함 (노래하는 목소리)</label>
      {mic && (
        <label>
          <span>마이크 지연 보정 · <span className="num">{micLatency}ms</span></span>
          <input type="range" min={0} max={200} step={5} value={micLatency} onChange={e => setMicLatency(Number(e.target.value))} disabled={state !== 'idle'} />
          <span className="note">방송에서 목소리가 반주보다 늦게 들리면 올리세요</span>
        </label>
      )}
      <div className="row">
        {state === 'idle'
          ? <button className="primary" onClick={start} disabled={!engine}>● 방송 시작</button>
          : <button onClick={() => { setState('stopping'); run.current?.stop() }}>■ 방송 종료</button>}
        {state === 'connecting' && <span className="note">중계 서버에 연결하는 중…</span>}
      </div>
      {status && <p className="ok" role="status">{status}</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <p className="note">방송 중에는 반주를 이 화면에서 재생하세요. 탭을 바꿔도 송출은 계속되지만, 노트북 절전 모드는 꺼 두세요.</p>
    </section>
  );
}

const fmtKey = (k: number) => (k > 0 ? `+${k}` : String(k));
