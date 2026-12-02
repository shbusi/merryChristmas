// Audio processing with ffmpeg (needs the rubberband filter: `ffmpeg -filters | grep rubberband`).
// Self-contained (no local imports) so scripts can run it with node --experimental-strip-types.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const KEY_SHIFTS = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
export const keyFile = (stem: string, shift: number) => `${stem}_k${shift}.m4a`;
export const MEDIA_DIR = process.env.MEDIA_DIR || path.join(process.cwd(), '.data', 'media');
export const songDir = (songId: string) => path.join(MEDIA_DIR, 'songs', songId);

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d });
    p.stderr.on('data', d => { err += d });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-600)}`)));
  });
}

export async function probeDuration(file: string): Promise<number> {
  const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const d = parseFloat(out);
  if (!Number.isFinite(d) || d <= 0) throw new Error('upload.duration');
  return Math.round(d * 1000) / 1000;
}

/**
 * Normalize loudness (EBU R128, -16 LUFS: streaming-friendly), then render every key
 * shift with Rubber Band. Pitch changes, tempo doesn't, so lyric timing stays valid.
 * Output: <dir>/<stem>_k<shift>.m4a (AAC 128k, faststart; decodes on every browser incl. iOS Safari).
 */
export async function renderKeys(input: string, dir: string, stem: string, shifts = KEY_SHIFTS, concurrency = 4): Promise<number[]> {
  fs.mkdirSync(dir, { recursive: true });
  const norm = path.join(dir, `${stem}_norm.wav`);
  await run('ffmpeg', ['-y', '-v', 'error', '-i', input, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', norm]);
  const done: number[] = [];
  const queue = [...shifts];
  const worker = async () => {
    for (let k = queue.shift(); k !== undefined; k = queue.shift()) {
      const af = k === 0 ? ['-af', 'anull'] : ['-af', `rubberband=pitch=${Math.pow(2, k / 12).toFixed(6)}:pitchq=quality`];
      await run('ffmpeg', ['-y', '-v', 'error', '-i', norm, ...af, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', path.join(dir, keyFile(stem, k))]);
      done.push(k);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  fs.rmSync(norm, { force: true });
  return done.sort((a, b) => a - b);
}

/** Decode any audio file to mono float32 PCM (for pitch analysis). */
export function decodePcm(file: string, sampleRate = 16000): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    p.stdout.on('data', (d: Buffer) => chunks.push(d));
    p.stderr.on('data', d => { err += d });
    p.on('error', reject);
    p.on('close', code => {
      if (code !== 0) return reject(new Error(`ffmpeg decode failed: ${err.slice(-300)}`));
      const buf = Buffer.concat(chunks);
      resolve(new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4)));
    });
  });
}

export const RATES = [1, 0.9, 0.8] as const;
/** File name for a stem at a key and tempo: mr_k-2.m4a, alto_k0_t80.m4a */
export const variantFile = (stem: string, shift: number, rate = 1) => `${stem}_k${shift}${rate === 1 ? '' : `_t${Math.round(rate * 100)}`}.m4a`;

/** Render one key/tempo variant from the stem's key-0 file (pitch and tempo changed independently). */
export async function renderVariant(dir: string, stem: string, shift: number, rate: number): Promise<string> {
  const out = path.join(dir, variantFile(stem, shift, rate));
  if (fs.existsSync(out)) return out;
  const src = path.join(dir, variantFile(stem, 0, 1));
  if (!fs.existsSync(src)) throw new Error(`no source for ${stem}`);
  const tmp = `${out}.${process.pid}.tmp.m4a`;
  const filters = [`rubberband=pitch=${Math.pow(2, shift / 12).toFixed(6)}:tempo=${rate}:pitchq=quality`];
  await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-af', filters.join(','), '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, out);
  return out;
}
