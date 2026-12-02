// Room moderation for the host, the church owner, or operators.
import { i18nForRequest } from '@/lib/i18n/server';
import { roomPublish } from '@/lib/live/roomhub';
import { moderatorFor } from '@/lib/live/room-access';
import { hideChat, patchRoom } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { t } = i18nForRequest(req);
  const { id } = await params;
  const { room, mod } = moderatorFor(req, id);
  if (!room) return fail(t('err.room.notFound'), 404);
  if (!mod) return fail(t('err.live.forbidden'), 403);
  const b = await body<{ action: string; msgId: string; userId: string; mode: string }>(req);
  switch (b.action) {
    case 'hide': {
      const m = await hideChat(id, String(b.msgId), 'host');
      if (!m) return fail(t('err.chat.gone'), 404);
      roomPublish(id, 'hide', { id: m.id });
      return json({ ok: true });
    }
    case 'mute':
    case 'unmute': {
      const uid = String(b.userId ?? '');
      const set = new Set(room.mutedUserIds ?? []);
      if (b.action === 'mute') set.add(uid); else set.delete(uid);
      await patchRoom(id, { mutedUserIds: [...set] });
      if (b.action === 'mute') for (const m of room.chat ?? []) if (m.userId === uid && !m.hidden) { await hideChat(id, m.id, 'host'); roomPublish(id, 'hide', { id: m.id }) }
      return json({ ok: true });
    }
    case 'mode': {
      const mode = b.mode === 'slow' || b.mode === 'off' ? b.mode : 'open';
      await patchRoom(id, { chatMode: mode });
      roomPublish(id, 'mode', { chatMode: mode });
      return json({ ok: true });
    }
  }
  return fail(t('err.badRequest'));
}
