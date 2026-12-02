// The relay asks where to send a room's stream. Authenticated with RELAY_SECRET (server to server).
import { getRoom } from '@/lib/store';
import { fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const secret = process.env.RELAY_SECRET;
  const auth = req.headers.get('authorization')?.replace(/^Bearer /, '');
  const devOk = !secret && process.env.NODE_ENV !== 'production';
  if (!devOk && auth !== secret) return fail('forbidden', 403);
  const room = getRoom((await params).id);
  if (!room || room.status === 'ended') return fail('not found', 404);
  if (room.provider === 'cloudflare' && room.cf) return json({ kind: 'rtmp', url: `${room.cf.rtmps.replace(/\/$/, '')}/${room.cf.key}` });
  return json({ kind: 'hls-local' });
}
