// Live rooms on Chanyang Room's own platform.
import { canHost, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { canControl } from '@/lib/live/hub';
import { newRoom, providerFor, roomFields } from '@/lib/live/room-create';
import { listRooms, newId } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** Public rooms that are live now. */
export function GET() {
  return json(listRooms('live').filter(r => r.visibility === 'public').map(r => ({ id: r.id, title: r.title, startedAt: r.startedAt })));
}

/** Open a room for a live session; only the session's controller can. */
export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (!canHost(user)) return fail(t('err.auth.churchPlan'), 402);
  const b = await body<{ title: string; visibility: string; sessionId: string }>(req);
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!b.sessionId || !canControl(b.sessionId, token)) return fail(t('err.live.forbidden'), 403);
  const { title, visibility } = roomFields(b);
  if (!title) return fail(t('err.room.title'));
  const id = newId('rm');
  let provider;
  try { provider = await providerFor(title, id) } catch { return fail(t('err.room.provider'), 502) }
  const room = await newRoom(user, { id, title, visibility, sessionId: b.sessionId, provider });
  return json({ id: room.id, inviteKey: room.inviteKey ?? null }, 201);
}
