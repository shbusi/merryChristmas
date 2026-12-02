// Operator review of reported chat: dismiss (restore), remove, or remove + ban the author.
import { roomPublish } from '@/lib/live/roomhub';
import { getRoom, getUser, hideChat, listReports, patchUser, setReportsStatus } from '@/lib/store';
import { body, fail, isAdmin, json } from '@/lib/http';

export async function POST(req: Request) {
  if (!isAdmin(req)) return fail('forbidden', 401);
  const b = await body<{ roomId: string; msgId: string; action: string }>(req);
  const room = getRoom(String(b.roomId ?? ''));
  const msg = room?.chat?.find(m => m.id === b.msgId);
  if (!room || !msg) return fail('not found', 404);
  if (b.action === 'dismiss') {
    await hideChat(room.id, msg.id, null);
    await setReportsStatus(msg.id, 'dismissed');
    return json({ ok: true });
  }
  if (b.action === 'remove' || b.action === 'ban') {
    await hideChat(room.id, msg.id, 'admin');
    roomPublish(room.id, 'hide', { id: msg.id });
    await setReportsStatus(msg.id, 'removed');
    if (b.action === 'ban') await patchUser(msg.userId, { banned: true });
    return json({ ok: true });
  }
  return fail('bad action');
}

export const dynamic = 'force-dynamic';

/** Open reports grouped by message, most-reported first. */
export function GET(req: Request) {
  if (!isAdmin(req)) return fail('forbidden', 401);
  const by = new Map<string, { roomId: string; msgId: string; reasons: string[]; at: number }>();
  for (const r of listReports('open')) {
    const g = by.get(r.msgId) ?? { roomId: r.roomId, msgId: r.msgId, reasons: [], at: r.at };
    g.reasons.push(r.reason); g.at = Math.max(g.at, r.at);
    by.set(r.msgId, g);
  }
  const out = [...by.values()].flatMap(g => {
    const room = getRoom(g.roomId);
    const m = room?.chat?.find(x => x.id === g.msgId);
    if (!room || !m) return [];
    return [{ ...g, roomTitle: room.title, text: m.text, author: m.name, authorId: m.userId, authorBanned: !!getUser(m.userId)?.banned, hidden: m.hidden ?? null, count: g.reasons.length }];
  }).sort((a, b) => b.count - a.count || b.at - a.at);
  return json(out);
}
