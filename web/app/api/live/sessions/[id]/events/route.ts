// Server-Sent Events: pushes playback state to overlays / projector screens.
import { getState, subscribe, viewerCount } from '@/lib/live/hub';
import type { LiveState } from '@/lib/live/timeline';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const initial = getState(id);
  if (!initial) return new Response('session not found', { status: 404 });
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (event: string, data: unknown) => {
        try { ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)) } catch { cleanup() }
      };
      send('state', initial);
      const unsub = subscribe(id, (s: LiveState) => send('state', s)) ?? (() => {});
      // keep-alive through proxies, and lets clients notice a dead connection
      const ping = setInterval(() => send('ping', { now: Date.now(), viewers: viewerCount(id) }), 15000);
      cleanup = () => { clearInterval(ping); unsub(); try { ctrl.close() } catch { /* closed */ } };
      req.signal.addEventListener('abort', () => cleanup());
    },
    cancel() { cleanup() },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
}
