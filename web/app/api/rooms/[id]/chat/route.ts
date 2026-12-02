import crypto from 'node:crypto';
import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { roomPublish } from '@/lib/live/roomhub';
import { roomForRequest } from '@/lib/live/room-access';
import { SLOW_MS, blockedWords, checkChat, makePacer } from '@/lib/moderation';
import { addChat } from '@/lib/store';
import { visibleChat } from '@/lib/live/rooms';
import { body, fail, json } from '@/lib/http';

const g = globalThis as unknown as { __chatPacer?: ReturnType<typeof makePacer> };
const pace = (g.__chatPacer ||= makePacer());

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const { id } = await params;
  const { room, ok } = roomForRequest(req, id);
  if (!room) return fail(t('err.room.notFound'), 404);
  if (!ok) return fail(t('err.room.invite'), 403);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (user.banned) return fail(t('err.chat.banned'), 403);
  if (room.status === 'ended' || room.chatMode === 'off') return fail(t('err.chat.off'), 409);
  if (room.mutedUserIds?.includes(user.id)) return fail(t('err.chat.muted'), 403);
  const check = checkChat(String((await body<{ text: string }>(req)).text ?? ''), blockedWords());
  if (!check.ok) return fail(t(`err.chat.${check.code}`));
  const wait = pace(`${id}:${user.id}`, SLOW_MS[room.chatMode === 'slow' ? 'slow' : 'open']);
  if (wait) return fail(t('err.chat.slow', { s: Math.ceil(wait / 1000) }), 429);
  const msg = await addChat(id, { id: crypto.randomBytes(6).toString('hex'), userId: user.id, name: user.name, text: check.text, at: Date.now(), reports: [] });
  const { reports: _r, ...pub } = msg;
  roomPublish(id, 'chat', pub);
  return json(pub, 201);
}

/** Full visible chat, for replays (filtered by the frame on screen on the client). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { room, ok } = roomForRequest(req, id);
  if (!room || !ok) return fail('not found', 404);
  return json(visibleChat(room, 5000));
}
