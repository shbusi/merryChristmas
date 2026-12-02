// Route-handler helpers for rooms: watch access (invite key) and moderator rights.
import { isAdminUser, userFromRequest } from '../auth';
import { getChurch, getRoom } from '../store';
import { canModerate, canWatch } from './rooms';

export function roomForRequest(req: Request, id: string) {
  const room = getRoom(id);
  if (!room) return { room: null, ok: false as const };
  const key = req.headers.get('x-room-key') ?? new URL(req.url).searchParams.get('k');
  return { room, ok: canWatch(room, key) };
}

export function moderatorFor(req: Request, roomId: string) {
  const user = userFromRequest(req);
  const room = getRoom(roomId);
  if (!room || !user) return { user, room, mod: false };
  const owner = room.churchId ? getChurch(room.churchId)?.ownerId : undefined;
  return { user, room, mod: canModerate(room, user, isAdminUser(user), owner) };
}
