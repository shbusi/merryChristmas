// Serves the relay's own HLS output for live rooms (playlist + segments) and keeps it for replays.
import fs from 'node:fs';
import path from 'node:path';
import { canWatch, roomDir } from '@/lib/live/rooms';
import { getRoom } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ room: string; file: string }> }) {
  const { room: id, file } = await params;
  if (!/^[\w-]+$/.test(id) || !/^(index\.m3u8|seg\d{1,6}\.ts)$/.test(file)) return new Response('Not found', { status: 404 });
  const room = getRoom(id);
  if (!room) return new Response('Not found', { status: 404 });
  // invite-only rooms: key in a header (hls.js), ?k=, or a cookie scoped to this room's path (Safari's native player)
  const cookieKey = /(?:^|;\s*)rk=([^;]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
  const key = req.headers.get('x-room-key') ?? new URL(req.url).searchParams.get('k') ?? (cookieKey ? decodeURIComponent(cookieKey) : null);
  if (!canWatch(room, key)) return new Response('Forbidden', { status: 403 });
  const p = path.join(roomDir(id), file);
  if (!fs.existsSync(p)) return new Response('Not found', { status: 404 });
  const playlist = file.endsWith('.m3u8');
  return new Response(fs.readFileSync(p), {
    headers: {
      'Content-Type': playlist ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      'Cache-Control': playlist ? 'no-store' : 'public, max-age=86400',
    },
  });
}
