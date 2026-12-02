// Schedule a room ahead of time; it shows on the church channel page until it goes live.
import { canHost, userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { newRoom, providerFor, roomFields } from '@/lib/live/room-create';
import { parseSchedule } from '@/lib/live/schedule';
import { newId } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request) {
  const { t } = i18nForRequest(req);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  if (!user.churchId) return fail(t('err.church.needed'), 409);
  if (!canHost(user)) return fail(t('err.auth.churchPlan'), 402);
  const b = await body<{ title: string; visibility: string; scheduledAt: string }>(req);
  const { title, visibility } = roomFields(b);
  if (!title) return fail(t('err.room.title'));
  const scheduledAt = parseSchedule(b.scheduledAt);
  if (!scheduledAt) return fail(t('err.room.when'));
  const id = newId('rm');
  let provider;
  try { provider = await providerFor(title, id) } catch { return fail(t('err.room.provider'), 502) }
  const room = await newRoom(user, { id, title, visibility, sessionId: '', scheduledAt, provider });
  return json({ id: room.id, inviteKey: room.inviteKey ?? null }, 201);
}
