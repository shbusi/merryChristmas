// Upcoming rooms I can start: my church's scheduled rooms (and my own).
import { userFromRequest } from '@/lib/auth';
import { listRooms } from '@/lib/store';
import { fail, json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const user = userFromRequest(req);
  if (!user) return fail('unauthorized', 401);
  const rooms = listRooms('ready').filter(r => r.scheduledAt && (r.hostUserId === user.id || (user.churchId && r.churchId === user.churchId)))
    .sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!))
    .map(r => ({ id: r.id, title: r.title, visibility: r.visibility, scheduledAt: r.scheduledAt, inviteKey: r.inviteKey ?? null, attached: !!r.sessionId }));
  return json(rooms);
}
