import { userFromRequest } from '@/lib/auth';
import { i18nForRequest } from '@/lib/i18n/server';
import { roomPublish } from '@/lib/live/roomhub';
import { roomForRequest } from '@/lib/live/room-access';
import { REPORTS_TO_HIDE } from '@/lib/moderation';
import { hideChat, reportChat } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

/** Report a chat message. Enough independent reports hide it until an operator reviews it. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const { id } = await params;
  const { room, ok } = roomForRequest(req, id);
  if (!room || !ok) return fail(t('err.room.notFound'), 404);
  const user = userFromRequest(req);
  if (!user) return fail(t('err.auth.required'), 401);
  const b = await body<{ msgId: string; reason: string }>(req);
  const m = await reportChat(id, String(b.msgId ?? ''), user.id, String(b.reason ?? ''));
  if (!m) return fail(t('err.chat.gone'), 404);
  if (m.userId === user.id) return fail(t('err.chat.selfReport'));
  if (!m.hidden && m.reports.length >= REPORTS_TO_HIDE) { await hideChat(id, m.id, 'reports'); roomPublish(id, 'hide', { id: m.id }) }
  return json({ ok: true });
}
