// Issue a short-lived token for the RTMP relay (relay/server.ts verifies it with RELAY_SECRET).
// With a roomId the token is bound to that room, and only the room's controller can get it.
// Signed-in hosts only (church plan, or demo mode): the relay spends server CPU and bandwidth.
import { i18nForRequest } from '@/lib/i18n/server';
import { issueRelayToken } from '@/lib/live/token';
import { canControl } from '@/lib/live/hub';
import { getRoom } from '@/lib/store';
import { canHost, userFromRequest } from '@/lib/auth';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const url = process.env.RELAY_URL;
  if (!url) return fail(t('err.relay.noUrl'), 503);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (!canHost(user)) return fail(t('err.auth.churchPlan'), 402);
  const { roomId } = await body<{ roomId: string }>(req);
  let room: string | undefined;
  if (roomId) {
    const r = getRoom(roomId);
    if (!r || r.status === 'ended') return fail(t('err.room.notFound'), 404);
    if (!canControl(r.sessionId, req.headers.get('authorization')?.replace(/^Bearer /, ''))) return fail(t('err.live.forbidden'), 403);
    room = r.id;
  }
  const secret = process.env.RELAY_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== '1') return fail(t('err.relay.noSecret'), 503);
    return json({ url, token: room ? `dev:${room}` : 'dev' });
  }
  return json({ url, token: issueRelayToken(secret, 600, Date.now(), room) });
}
