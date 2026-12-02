// Start a scheduled room from a live session (the session's controller, a church member who can host).
import { canHost, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { canControl } from '@/lib/live/hub';
import { moderatorFor } from '@/lib/live/room-access';
import { deleteRoom, patchRoom } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const { id } = await params;
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  const { room, mod } = moderatorFor(req, id);
  if (!room || room.status !== 'ready') return fail(t('err.room.notFound'), 404);
  const sameChurch = !!user.churchId && room.churchId === user.churchId;
  if (!(mod || sameChurch) || !canHost(user)) return fail(t('err.live.forbidden'), 403);
  const { sessionId } = await body<{ sessionId: string }>(req);
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!sessionId || !canControl(sessionId, token)) return fail(t('err.live.forbidden'), 403);
  await patchRoom(id, { sessionId, hostUserId: room.hostUserId ?? user.id });
  return json({ id, inviteKey: room.inviteKey ?? null });
}

/** Cancel a scheduled room that never started. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const { id } = await params;
  const { room, mod } = moderatorFor(req, id);
  if (!room) return fail(t('err.room.notFound'), 404);
  if (!mod) return fail(t('err.live.forbidden'), 403);
  if (room.status !== 'ready' || room.startedAt) return fail(t('err.badRequest'), 409);
  await deleteRoom(id);
  return json({ ok: true });
}
