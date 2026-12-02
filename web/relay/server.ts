// RTMP relay: browser → WebSocket (WebM from MediaRecorder) → ffmpeg → YouTube / Facebook / Twitch / custom RTMP.
// Browsers can't speak RTMP, so this small process does the push. One ffmpeg per stream,
// one encode, fanned out to every destination with the tee muxer.
//
// Run:  node --experimental-strip-types relay/server.ts      (npm run relay)
// Env:  RELAY_PORT=8090  RELAY_SECRET=<same as the app>  RELAY_ALLOWED_ORIGINS=https://your.app
//       RELAY_ALLOW_CUSTOM=1 (allow "기타 RTMP")  RELAY_DEV_FILE_DIR=/tmp/x (dev: also write an .flv for testing)
import http from 'node:http';
import path from 'node:path';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { WebSocketServer, type WebSocket } from 'ws';
import { ingestUrl, maskKey, type Destination } from '../lib/live/destinations.ts';
import { verifyRelayToken } from '../lib/live/token.ts';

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

function ffmpegArgs(outputs: string[]): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1',
    '-fflags', '+genpts', '-thread_queue_size', '1024', '-i', 'pipe:0',
    '-map', '0:v:0', '-map', '0:a:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
    '-r', '30', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0', // 2s keyframes: YouTube/Facebook requirement
    '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
    '-flags', '+global_header',
    '-f', 'tee', outputs.map(u => `[f=flv:onfail=ignore:flvflags=no_duration_filesize]${u}`).join('|'),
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

  const finish = (msg?: { type: string; message?: string }) => {
    clearTimeout(startTimer);
    if (msg) send(ws, msg);
    if (ff) { const p = ff; ff = null; p.stdin.end(); setTimeout(() => p.kill('SIGKILL'), 5000).unref() }
    if (counted) { counted = false; active-- }
    if (ws.readyState === ws.OPEN) ws.close();
  };

  ws.on('message', (data: Buffer, isBinary: boolean) => {
    if (!started) {
      if (isBinary) return finish({ type: 'error', message: '시작 메시지가 먼저 와야 합니다.' });
      let m: { type?: string; token?: string; destinations?: Destination[] };
      try { m = JSON.parse(data.toString()) } catch { return finish({ type: 'error', message: '잘못된 메시지입니다.' }) }
      if (m.type !== 'start') return finish({ type: 'error', message: '잘못된 메시지입니다.' });
      const okToken = SECRET ? verifyRelayToken(String(m.token ?? ''), SECRET) : m.token === 'dev';
      if (!okToken) return finish({ type: 'error', message: '송출 권한이 만료되었습니다. 다시 시도하세요.' });
      if (active >= MAX_STREAMS) return finish({ type: 'error', message: '지금은 송출 서버가 가득 찼습니다. 잠시 후 다시 시도하세요.' });
      const dests = Array.isArray(m.destinations) ? m.destinations.slice(0, MAX_DESTINATIONS) : [];
      let outputs: string[];
      try { outputs = dests.map(d => ingestUrl(d, ALLOW_CUSTOM)) } catch (e) { return finish({ type: 'error', message: (e as Error).message }) }
      if (DEV_FILE_DIR) outputs.push(path.join(DEV_FILE_DIR, `stream-${Date.now()}.flv`));
      if (!outputs.length) return finish({ type: 'error', message: '송출할 곳이 없습니다.' });

      started = true; counted = true; active++;
      clearTimeout(startTimer);
      const masked = outputs.map(maskKey);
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
        if (msg) { console.warn(`[relay] ffmpeg: ${msg}`); send(ws, { type: 'warning', message: `송출 경고: ${msg.slice(0, 200)}` }) }
      });
      ff.stdin.on('error', () => { /* ffmpeg exited; handled below */ });
      ff.on('close', (code: number | null) => { console.log(`[relay] ffmpeg exited ${code}`); finish({ type: 'ended', message: code ? `송출이 중단되었습니다 (코드 ${code}).` : undefined }) });
      send(ws, { type: 'ready', outputs: dests.map(d => d.platform) });
      return;
    }
    if (!isBinary || !ff) return;
    if (ff.stdin.writableLength > MAX_BUFFERED) return finish({ type: 'error', message: '서버 처리가 밀려 송출을 멈췄습니다. 인터넷 연결이나 서버 사양을 확인하세요.' });
    ff.stdin.write(data);
  });

  ws.on('close', () => finish());
  ws.on('error', () => finish());
});

server.listen(PORT, () => console.log(`[relay] listening on :${PORT} /stream${SECRET ? '' : ' (dev token mode)'}${DEV_FILE_DIR ? ` · dev copy → ${DEV_FILE_DIR}` : ''}`));
