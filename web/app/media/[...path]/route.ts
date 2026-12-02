// Local media server (development / single-server deploys). In production point
// NEXT_PUBLIC_MEDIA_BASE at the R2 public bucket and pre-render variants there.
// Part stems and slow-practice tempos are rendered on first request and cached on disk.
import fs from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR, renderVariant } from '@/lib/processing';

const FILE = /^songs\/([\w-]+)\/(mr|guide|alto|tenor|bass)_k(-?\d+)(?:_t(80|90))?\.m4a$/;
const inflight = new Map<string, Promise<string>>();

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const rel = path.normalize((await params).path.join('/'));
  const m = FILE.exec(rel);
  // Only rendered audio is public; sources, originals and seeds stay private.
  if (rel.startsWith('..') || path.isAbsolute(rel) || !m) return new Response('Not found', { status: 404 });
  const file = path.join(MEDIA_DIR, rel);
  if (!fs.existsSync(file)) {
    const shift = Number(m[3]), rate = m[4] ? Number(m[4]) / 100 : 1;
    if (shift < -6 || shift > 6) return new Response('Not found', { status: 404 });
    const dir = path.join(MEDIA_DIR, 'songs', m[1]);
    let job = inflight.get(file);
    if (!job) {
      job = renderVariant(dir, m[2], shift, rate).finally(() => inflight.delete(file));
      inflight.set(file, job);
    }
    try { await job } catch { return new Response('Not found', { status: 404 }) }
  }
  const stat = fs.statSync(file);
  return new Response(fs.readFileSync(file), {
    headers: { 'Content-Type': 'audio/mp4', 'Content-Length': String(stat.size), 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
