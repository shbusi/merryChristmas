import { canControl, publish } from '@/lib/live/hub';
import { getSong } from '@/lib/store';
import { body, fail, json } from '@/lib/http';

type In = { songId: string | null; key: number; guide: boolean; playing: boolean; position: number; at: number };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!canControl(id, token)) return fail('방송 세션을 제어할 권한이 없습니다.', 403);
  const b = await body<In>(req);
  if (b.songId != null && !getSong(String(b.songId))) return fail('곡을 찾을 수 없습니다.', 404);
  const key = Number(b.key), position = Number(b.position);
  if (!Number.isInteger(key) || key < -6 || key > 6 || !Number.isFinite(position) || position < 0) return fail('상태 값이 올바르지 않습니다.');
  const s = publish(id, {
    songId: b.songId == null ? null : String(b.songId), key, guide: !!b.guide, playing: !!b.playing, position,
    at: typeof b.at === 'number' ? b.at : undefined,
  });
  return s ? json(s) : fail('방송 세션이 없습니다.', 404);
}
