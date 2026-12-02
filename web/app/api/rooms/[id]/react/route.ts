// Reactions (🙏 🙌 ❤️ 🕊️): no sign-in needed, paced per visitor.
import { userFromRequest } from '@/lib/auth';
import { roomPublish } from '@/lib/live/roomhub';
import { roomForRequest } from '@/lib/live/room-access';
import { REACTIONS, makePacer } from '@/lib/moderation';
import { addReaction, type Reaction } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

const g = globalThis as unknown as { __reactPacer?: ReturnType<typeof makePacer> };
const pace = (g.__reactPacer ||= makePacer());

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { room, ok } = roomForRequest(req, id);
  if (!room || !ok || room.status !== 'live') return fail('not available', 404);
  const { kind } = await body<{ kind: string }>(req);
  if (!REACTIONS.includes(kind as Reaction)) return fail('bad reaction');
  const who = userFromRequest(req)?.id ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'anon';
  if (pace(`${id}:${who}`, 400)) return json({ ok: false }, 429);
  const count = await addReaction(id, kind as Reaction);
  roomPublish(id, 'react', { kind, count });
  return json({ ok: true, count });
}
