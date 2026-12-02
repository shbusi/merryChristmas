// Server-Sent Events for a room: chat, reactions and moderation, live.
import { roomSubscribe, roomViewers } from '@/lib/live/roomhub';
import { roomForRequest } from '@/lib/live/room-access';
import { visibleChat } from '@/lib/live/rooms';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { room, ok } = roomForRequest(req, id);
  if (!room) return new Response('not found', { status: 404 });
  if (!ok) return new Response('forbidden', { status: 403 });
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (event: string, data: unknown) => { try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) } catch { cleanup() } };
      send('init', { chat: visibleChat(room), reactions: room.reactions ?? {}, chatMode: room.chatMode ?? 'open' });
      const unsub = roomSubscribe(id, send);
      const ping = setInterval(() => send('ping', { viewers: roomViewers(id) }), 15000);
      cleanup = () => { clearInterval(ping); unsub(); try { ctrl.close() } catch { /* closed */ } };
      req.signal.addEventListener('abort', () => cleanup());
    },
    cancel() { cleanup() },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' } });
}
