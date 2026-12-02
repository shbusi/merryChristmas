// RTMP relay: browser → WebSocket (WebM from MediaRecorder) → ffmpeg → YouTube / Facebook / Twitch / custom RTMP.
// Browsers can't speak RTMP, so this small process does the push. One ffmpeg per stream,
// one encode, fanned out to every destination with the tee muxer.
//
// Run:  node --experimental-strip-types relay/server.ts      (npm run relay)
// Env:  RELAY_PORT=8090  RELAY_SECRET=<same as the app>  RELAY_ALLOWED_ORIGINS=https://your.app
//       RELAY_ALLOW_CUSTOM=1 (allow "기타 RTMP")  RELAY_DEV_FILE_DIR=/tmp/x (dev: also write an .flv for testing)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { WebSocketServer, type WebSocket } from 'ws';
import { ingestUrl, maskKey, type Destination } from '../lib/live/destinations.ts';
import { readRelayToken } from '../lib/live/token.ts';
import { roomDir } from '../lib/live/rooms.ts';

const APP_URL = (process.env.RELAY_APP_URL || 'http://localhost:3000').replace(/\/$/, ''); // where /api/rooms/<id>/ingest lives

const PORT = Number(process.env.RELAY_PORT || 8090);
const SECRET = process.env.RELAY_SECRET || '';
const ALLOW_CUSTOM = process.env.RELAY_ALLOW_CUSTOM === '1';
const DEV_FILE_DIR = process.env.RELAY_DEV_FILE_DIR || '';
const ORIGINS = (process.env.RELAY_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const MAX_DESTINATIONS = 4;
const MAX_STREAMS = Number(process.env.RELAY_MAX_STREAMS || 4);
const MAX_BUFFERED = 32 * 1024 * 1024; // drop the stream if ffmpeg falls this far behind

if (!SECRET && process.env.NODE_ENV === 'production') {
  console.error('RELAY_SECRET is required in production');
  process.exit(1);
}

let active = 0;
const send = (ws: WebSocket, m: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)) };
const scrub = (s: string) => s.replace(/rtmps?:\/\/\S+/g, u => maskKey(u));

type Out = { kind: 'flv' | 'hls'; target: string };

/** Where a Chanyang Room live room's stream goes: Cloudflare Stream (RTMPS) or our own HLS on disk. */
async function roomOutput(room: string): Promise<Out> {
  const r = await fetch(`${APP_URL}/api/rooms/${encodeURIComponent(room)}/ingest`, { headers: SECRET ? { Authorization: `Bearer ${SECRET}` } : {} });
  if (!r.ok) throw new Error('relay.room');
  const j = await r.json() as { kind: string; url?: string };
  if (j.kind === 'rtmp' && j.url) return { kind: 'flv', target: j.url };
  const dir = roomDir(room);
  fs.mkdirSync(dir, { recursive: true });
  return { kind: 'hls', target: path.join(dir, 'index.m3u8') };
}

function teeSlave(o: Out): string {
  if (o.kind === 'flv') return `[f=flv:onfail=ignore:flvflags=no_duration_filesize]${o.target}`;
  // event playlist keeps every segment (live now, replay later); program_date_time lets viewers map frames to wall time
  const seg = path.join(path.dirname(o.target), 'seg%05d.ts');
  return `[f=hls:onfail=ignore:hls_time=2:hls_list_size=0:hls_playlist_type=event:hls_flags=program_date_time+independent_segments:hls_segment_filename=${seg}]${o.target}`;
}

function ffmpegArgs(outputs: Out[]): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1',
    '-fflags', '+genpts', '-thread_queue_size', '1024', '-i', 'pipe:0',
    '-map', '0:v:0', '-map', '0:a:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
    '-r', '30', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', // 2s keyframes: YouTube/Facebook requirement
    '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
    '-flags', '+global_header',
    '-f', 'tee', outputs.map(teeSlave).join('|'),
  ];
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, active })); return }
  res.writeHead(404); res.end();
});

const wss = new WebSocketServer({
  server, path: '/stream', maxPayload: 8 * 1024 * 1024,
  verifyClient: ({ origin }: { origin?: string }) => ORIGINS.length === 0 || (!!origin && ORIGINS.includes(origin)),
});

wss.on('connection', (ws: WebSocket) => {
  let ff: ChildProcessWithoutNullStreams | null = null;
  let started = false;
  let counted = false;
  const startTimer = setTimeout(() => { if (!started) ws.close(4000, 'start timeout') }, 10_000);

  const finish = (msg?: { type: string; code?: string; detail?: string }) => {
    clearTimeout(startTimer);
    if (msg) send(ws, msg);
    if (ff) { const p = ff; ff = null; p.stdin.end(); setTimeout(() => p.kill('SIGKILL'), 5000).unref() }
    if (counted) { counted = false; active-- }
    if (ws.readyState === ws.OPEN) ws.close();
  };

  let starting = false;
  ws.on('message', async (data: Buffer, isBinary: boolean) => {
    if (!started) {
      if (starting) return; // chunks that arrive while we're still resolving outputs are dropped
      starting = true;
      if (isBinary) return finish({ type: 'error', code: 'relay.protocol' });
      let m: { type?: string; token?: string; destinations?: Destination[] };
      try { m = JSON.parse(data.toString()) } catch { return finish({ type: 'error', code: 'relay.protocol' }) }
      if (m.type !== 'start') return finish({ type: 'error', code: 'relay.protocol' });
      const tok = String(m.token ?? '');
      const claims = SECRET ? readRelayToken(tok, SECRET) : tok === 'dev' || tok.startsWith('dev:') ? { room: tok.slice(4) || undefined } : null;
      if (!claims) return finish({ type: 'error', code: 'relay.token' });
      if (active >= MAX_STREAMS) return finish({ type: 'error', code: 'relay.full' });
      const dests = Array.isArray(m.destinations) ? m.destinations.slice(0, MAX_DESTINATIONS) : [];
      let outputs: Out[];
      try { outputs = dests.map(d => ({ kind: 'flv' as const, target: ingestUrl(d, ALLOW_CUSTOM) })) } catch (e) { return finish({ type: 'error', code: (e as Error).message }) }
      if (claims.room && /^[\w-]+$/.test(claims.room)) {
        try { outputs.push(await roomOutput(claims.room)) } catch { return finish({ type: 'error', code: 'relay.room' }) }
      }
      if (DEV_FILE_DIR) outputs.push({ kind: 'flv', target: path.join(DEV_FILE_DIR, `stream-${Date.now()}.flv`) });
      if (!outputs.length) return finish({ type: 'error', code: 'relay.noDest' });

      started = true; counted = true; active++;
      clearTimeout(startTimer);
      const masked = outputs.map(o => maskKey(o.target));
      console.log(`[relay] start → ${masked.join(', ')}`);
      ff = spawn('ffmpeg', ffmpegArgs(outputs));
      let prog: Record<string, string> = {};
      ff.stdout.on('data', (chunk: Buffer) => {
        for (const line of chunk.toString().split('\n')) {
          const [k, v] = line.split('=');
          if (!k || v === undefined) continue;
          prog[k.trim()] = v.trim();
          if (k === 'progress') {
            send(ws, { type: 'status', fps: Math.round(Number(prog.fps) || 0), bitrate: prog.bitrate ?? '-', time: (prog.out_time ?? '').split('.')[0] });
            prog = {};
          }
        }
      });
      ff.stderr.on('data', (chunk: Buffer) => {
        const msg = scrub(chunk.toString().trim());
        if (msg) { console.warn(`[relay] ffmpeg: ${msg}`); send(ws, { type: 'warning', code: 'relay.warning', detail: msg.slice(0, 200) }) }
      });
      ff.stdin.on('error', () => { /* ffmpeg exited; handled below */ });
      ff.on('close', (code: number | null) => { console.log(`[relay] ffmpeg exited ${code}`); finish(code ? { type: 'ended', code: 'relay.stopped', detail: String(code) } : { type: 'ended' }) });
      send(ws, { type: 'ready', outputs: [...dests.map(d => d.platform), ...(claims.room ? ['chanyang'] : [])] });
      return;
    }
    if (!isBinary || !ff) return;
    if (ff.stdin.writableLength > MAX_BUFFERED) return finish({ type: 'error', code: 'relay.backlog' });
    ff.stdin.write(data);
  });

  ws.on('close', () => finish());
  ws.on('error', () => finish());
});

server.listen(PORT, () => console.log(`[relay] listening on :${PORT} /stream${SECRET ? '' : ' (dev token mode)'}${DEV_FILE_DIR ? ` · dev copy → ${DEV_FILE_DIR}` : ''}`));
