// Local media server (development / single-server deploys). In production point
// NEXT_PUBLIC_MEDIA_BASE at the R2 public bucket and this route goes unused.
import fs from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR } from '@/lib/processing';

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  const rel = path.normalize(parts.join('/'));
  // Only rendered key files are public; sources, originals and seeds stay private.
  if (rel.startsWith('..') || path.isAbsolute(rel) || !/^songs\/[\w-]+\/(mr|guide)_k-?\d+\.m4a$/.test(rel)) {
    return new Response('Not found', { status: 404 });
  }
  const file = path.join(MEDIA_DIR, rel);
  let stat: fs.Stats;
  try { stat = fs.statSync(file) } catch { return new Response('Not found', { status: 404 }) }
  return new Response(fs.readFileSync(file), {
    headers: {
      'Content-Type': 'audio/mp4',
      'Content-Length': String(stat.size),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
