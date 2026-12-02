import { i18nForRequest } from '@/lib/i18n/server';
import { canControl } from '@/lib/live/hub';
import { getRoom, patchRoom } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

/** Controller marks the room live / ended. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const room = getRoom((await params).id);
  if (!room) return fail(t('err.room.notFound'), 404);
  if (!canControl(room.sessionId, req.headers.get('authorization')?.replace(/^Bearer /, ''))) return fail(t('err.live.forbidden'), 403);
  const { status } = await body<{ status: string }>(req);
  if (status === 'live' && room.status !== 'ended') return json(await patchRoom(room.id, { status: 'live', startedAt: room.startedAt ?? new Date().toISOString() }).then(() => ({ ok: true })));
  if (status === 'ended') return json(await patchRoom(room.id, { status: 'ended', endedAt: new Date().toISOString() }).then(() => ({ ok: true })));
  return fail(t('err.badRequest'));
}
