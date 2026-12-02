// Live rooms on Chanyang Room's own platform.
import crypto from 'node:crypto';
import { canHost, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { canControl } from '@/lib/live/hub';
import { cfStreamEnabled, createLiveInput } from '@/lib/live/cloudflare';
import { createRoom, listRooms, newId } from '@/lib/store';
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
  const title = String(b.title ?? '').trim().slice(0, 100);
  if (!title) return fail(t('err.room.title'));
  const visibility = b.visibility === 'invite' ? 'invite' : 'public';
  const id = newId('rm');
  let cf;
  if (cfStreamEnabled()) {
    try { cf = await createLiveInput(`${title} (${id})`) } catch { return fail(t('err.room.provider'), 502) }
  }
  const room = await createRoom({
    id, title, visibility, hostUserId: user.id, inviteKey: visibility === 'invite' ? crypto.randomBytes(9).toString('base64url') : undefined,
    sessionId: b.sessionId, status: 'ready', provider: cf ? 'cloudflare' : 'local', cf, history: [], createdAt: new Date().toISOString(),
  });
  return json({ id: room.id, inviteKey: room.inviteKey ?? null }, 201);
}
