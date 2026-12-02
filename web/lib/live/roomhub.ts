// In-memory fan-out for room chat / reactions / moderation (single server, like hub.ts).
type Fn = (event: string, data: unknown) => void;
const g = globalThis as unknown as { __roomHub?: Map<string, Set<Fn>> };
const rooms = (g.__roomHub ||= new Map());

export function roomSubscribe(roomId: string, fn: Fn): () => void {
  let set = rooms.get(roomId);
  if (!set) { set = new Set(); rooms.set(roomId, set) }
  set.add(fn);
  return () => { set!.delete(fn); if (!set!.size) rooms.delete(roomId) };
}
export function roomPublish(roomId: string, event: string, data: unknown) {
  for (const fn of rooms.get(roomId) ?? []) fn(event, data);
}
export const roomViewers = (roomId: string) => rooms.get(roomId)?.size ?? 0;
